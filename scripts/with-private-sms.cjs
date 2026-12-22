const fs = require('node:fs/promises');
const path = require('node:path');
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');

module.exports = function withPrivateSms(config) {
  const packageName = config.android.package;
  config = withMainApplication(config, mod => {
    const contents = mod.modResults.contents;
    const packages = 'PackageList(this).packages';
    const add = 'add(PrivateSmsPackage())';
    if (contents.includes(add)) return mod;
    if (mod.modResults.language !== 'kt' || !contents.includes(packages)) {
      throw new Error('Unable to register the private SMS package in MainApplication.kt');
    }
    mod.modResults.contents = contents.replace(packages, packages + '.apply { ' + add + ' }');
    return mod;
  });
  return withDangerousMod(config, ['android', async mod => {
    const directory = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', ...packageName.split('.'));
    const template = await fs.readFile(path.join(mod.modRequest.projectRoot, 'scripts', 'native', 'PrivateSmsPackage.kt'), 'utf8');
    await fs.mkdir(directory, { recursive: true });
    await fs.writeFile(path.join(directory, 'PrivateSmsPackage.kt'), template.replace('__PACKAGE_NAME__', packageName));
    return mod;
  }]);
};
