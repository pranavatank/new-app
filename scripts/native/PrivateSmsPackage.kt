package __PACKAGE_NAME__

import android.Manifest
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.provider.BaseColumns
import android.provider.DocumentsContract
import android.provider.Telephony
import android.util.JsonWriter
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.util.Locale
import java.util.concurrent.atomic.AtomicReference

private const val CREATE_SMS_ARCHIVE = 7112

class PrivateSmsPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(PrivateSmsModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class PrivateSmsModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName() = "RojnishiPrivateSms"

    private val pendingExport = AtomicReference<Promise?>()
    private val exportListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != CREATE_SMS_ARCHIVE) return
            val promise = pendingExport.getAndSet(null) ?: return
            val destination = data?.data
            if (resultCode != Activity.RESULT_OK || destination == null) {
                promise.resolve(null)
                return
            }
            context.runOnNativeModulesQueueThread {
                run(promise, onFailure = {
                    runCatching { DocumentsContract.deleteDocument(context.contentResolver, destination) }
                }) { db ->
                    requireEnabled(db)
                    writeArchive(db, destination)
                }
            }
        }
    }

    init {
        context.addActivityEventListener(exportListener)
    }

    override fun invalidate() {
        context.removeActivityEventListener(exportListener)
        pendingExport.getAndSet(null)?.resolve(null)
        super.invalidate()
    }

    private fun <T> run(promise: Promise, onFailure: (() -> Unit)? = null, action: (SQLiteDatabase) -> T) {
        try {
            val path = File(context.noBackupFilesDir, "private-sms.db")
            SQLiteDatabase.openOrCreateDatabase(path, null).use { db ->
                db.rawQuery("PRAGMA secure_delete = ON", null).use { it.moveToFirst() }
                db.execSQL("CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value INTEGER)")
                db.execSQL("CREATE TABLE IF NOT EXISTS ignored_senders (sender TEXT PRIMARY KEY)")
                db.execSQL("""
                    CREATE TABLE IF NOT EXISTS messages (
                        source_id TEXT PRIMARY KEY, received_at INTEGER NOT NULL,
                        sender TEXT, body TEXT
                    )
                """.trimIndent())
                db.execSQL("CREATE INDEX IF NOT EXISTS messages_time ON messages(received_at DESC, source_id DESC) WHERE body IS NOT NULL")
                promise.resolve(action(db))
            }
        } catch (error: Exception) {
            onFailure?.invoke()
            if (error is SecurityException) {
                promise.reject("SMS_PERMISSION", "Android denied access to the SMS inbox.")
            } else {
                promise.reject("SMS_UNAVAILABLE", "The private SMS operation could not be completed.")
            }
        }
    }

    private fun isEnabled(db: SQLiteDatabase): Boolean =
        db.rawQuery("SELECT value FROM settings WHERE name = 'enabled'", null).use {
            it.moveToFirst() && it.getInt(0) == 1
        }

    private fun requireEnabled(db: SQLiteDatabase) {
        check(isEnabled(db))
    }

    @ReactMethod
    fun getEnabled(promise: Promise) = run(promise, action = ::isEnabled)

    @ReactMethod
    fun setEnabled(enabled: Boolean, promise: Promise) = run(promise) { db ->
        db.execSQL("INSERT OR REPLACE INTO settings (name, value) VALUES ('enabled', ?)", arrayOf(if (enabled) 1 else 0))
        null
    }

    @ReactMethod
    fun importInbox(promise: Promise) = run(promise) { db ->
        requireEnabled(db)
        if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
            throw SecurityException()
        }

        val columns = arrayOf(
            BaseColumns._ID,
            Telephony.TextBasedSmsColumns.DATE,
            Telephony.TextBasedSmsColumns.ADDRESS,
            Telephony.TextBasedSmsColumns.BODY
        )
        val insert = db.compileStatement("""
            INSERT OR IGNORE INTO messages (source_id, received_at, sender, body)
            SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM ignored_senders WHERE sender = ?)
        """.trimIndent())
        var added = 0
        db.beginTransaction()
        try {
            insert.use { statement ->
                val inbox = context.contentResolver.query(Telephony.Sms.Inbox.CONTENT_URI, columns, null, null, null)
                    ?: error("Inbox unavailable")
                inbox.use { cursor ->
                    while (cursor.moveToNext()) {
                        val receivedAt = cursor.getLong(1)
                        val sender = cursor.getString(2).orEmpty().trim()
                        val senderKey = sender.uppercase(Locale.ROOT)
                        statement.bindString(1, "${cursor.getLong(0)}:$receivedAt")
                        statement.bindLong(2, receivedAt)
                        statement.bindString(3, sender)
                        statement.bindString(4, cursor.getString(3).orEmpty())
                        statement.bindString(5, senderKey)
                        if (statement.executeInsert() != -1L) added++
                    }
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        added
    }

    @ReactMethod
    fun listMessages(beforeTime: Double, beforeId: String?, pageSize: Int, promise: Promise) = run(promise) { db ->
        requireEnabled(db)
        val before = if (beforeId == null) "" else "AND (received_at < ? OR (received_at = ? AND source_id < ?))"
        val time = beforeTime.toLong().toString()
        val limit = pageSize.coerceIn(1, 200).toString()
        val args = if (beforeId == null) arrayOf(limit) else arrayOf(time, time, beforeId, limit)
        val messages = Arguments.createArray()
        db.rawQuery("""
            SELECT source_id, received_at, sender, body FROM messages WHERE body IS NOT NULL
            $before ORDER BY received_at DESC, source_id DESC LIMIT ?
        """.trimIndent(), args).use { cursor ->
            while (cursor.moveToNext()) {
                messages.pushMap(Arguments.createMap().apply {
                    putString("id", cursor.getString(0))
                    putDouble("receivedAt", cursor.getLong(1).toDouble())
                    putString("sender", cursor.getString(2))
                    putString("body", cursor.getString(3))
                })
            }
        }
        val total = db.rawQuery("SELECT COUNT(*) FROM messages WHERE body IS NOT NULL", null).use {
            if (it.moveToFirst()) it.getInt(0) else 0
        }
        Arguments.createMap().apply {
            putArray("messages", messages)
            putInt("total", total)
        }
    }

    @ReactMethod
    fun exportArchive(promise: Promise) {
        val activity = context.currentActivity
        if (activity == null || !pendingExport.compareAndSet(null, promise)) {
            promise.reject("SMS_EXPORT", "Unable to open the SMS archive save dialog.")
            return
        }
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_TITLE, "rojnishi-sms.json")
        }
        context.runOnUiQueueThread {
            try {
                activity.startActivityForResult(intent, CREATE_SMS_ARCHIVE)
            } catch (_: Exception) {
                if (pendingExport.compareAndSet(promise, null)) {
                    promise.reject("SMS_EXPORT", "Unable to open the SMS archive save dialog.")
                }
            }
        }
    }

    private fun writeArchive(db: SQLiteDatabase, destination: Uri): Int {
        val output = context.contentResolver.openOutputStream(destination, "wt")
            ?: error("No output stream for archive")
        var count = 0
        JsonWriter(output.bufferedWriter(Charsets.UTF_8)).use { json ->
            json.beginObject()
            json.name("schemaVersion").value(1L)
            json.name("exportedAtEpochMs").value(System.currentTimeMillis())
            json.name("messages").beginArray()
            db.rawQuery("""
                SELECT source_id, received_at, sender, body FROM messages
                WHERE body IS NOT NULL ORDER BY received_at DESC, source_id DESC
            """.trimIndent(), null).use { cursor ->
                while (cursor.moveToNext()) {
                    json.beginObject()
                    json.name("sourceId").value(cursor.getString(0))
                    json.name("receivedAtEpochMs").value(cursor.getLong(1))
                    json.name("sender").value(cursor.getString(2).orEmpty())
                    json.name("body").value(cursor.getString(3))
                    json.endObject()
                    count++
                }
            }
            json.endArray()
            json.endObject()
        }
        return count
    }

    @ReactMethod
    fun removeMessage(id: String, promise: Promise) = run(promise) { db ->
        requireEnabled(db)
        db.execSQL("UPDATE messages SET sender = NULL, body = NULL WHERE source_id = ?", arrayOf(id))
        null
    }

    @ReactMethod
    fun ignoreSender(sender: String, promise: Promise) = run(promise) { db ->
        requireEnabled(db)
        val key = sender.trim().uppercase(Locale.ROOT)
        require(key.isNotEmpty())
        db.insertWithOnConflict("ignored_senders", null, ContentValues().apply { put("sender", key) }, SQLiteDatabase.CONFLICT_IGNORE)
        null
    }
}
