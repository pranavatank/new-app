const defaultVariant = require('./variant.json');

module.exports = ({ config }) => {
  const variant = process.env.ROJNISHI_VARIANT ??
    (process.env.ROJNISHI_PRIVATE_SMS === '1' ? 'sms' : defaultVariant.android);

  if (variant === 'no-sms') {
    return {
      ...config,
      name: 'Rojnishi',
      android: {
        ...config.android,
        package: 'com.rojnishi.app.nosms',
        // The base app intentionally retains only biometric permissions.
        permissions: (config.android.permissions ?? []).filter(permission =>
          !/SMS/i.test(permission)),
      },
      plugins: (config.plugins ?? []).filter(plugin =>
        !(typeof plugin === 'string' && /private-sms/i.test(plugin))),
    };
  }

  if (variant !== 'sms') throw new Error(`Unknown ROJNISHI_VARIANT: ${variant}`);

  const developmentClient = process.env.ROJNISHI_SMS_DEV_CLIENT === '1';
  return {
    ...config,
    name: developmentClient ? 'Rojnishi SMS Dev' : 'Rojnishi SMS',
    android: {
      ...config.android,
      package: developmentClient ? 'com.rojnishi.app.smsdev' : 'com.rojnishi.app.smstest',
      permissions: [...new Set([...(config.android.permissions ?? []), 'android.permission.READ_SMS'])],
    },
    plugins: [...(config.plugins ?? []), './scripts/with-private-sms.cjs'],
  };
};
