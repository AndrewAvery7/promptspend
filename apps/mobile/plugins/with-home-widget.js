const { withEntitlementsPlist, withXcodeProject } = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const NAME = 'HomeWidgets';
const GROUP = 'group.com.promptspend.app';
const SOURCE = path.join(__dirname, '..', 'targets', 'home-widget');
const FILES = ['HomeWidgets.swift', 'PrivacyInfo.xcprivacy'];

const plist = (body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${body}</dict>\n</plist>\n`;

const INFO = plist(
  [
    ['CFBundleDevelopmentRegion', 'en'],
    ['CFBundleDisplayName', 'PromptSpend'],
    ['CFBundleExecutable', '$(EXECUTABLE_NAME)'],
    ['CFBundleIdentifier', '$(PRODUCT_BUNDLE_IDENTIFIER)'],
    ['CFBundleInfoDictionaryVersion', '6.0'],
    ['CFBundleName', '$(PRODUCT_NAME)'],
    ['CFBundlePackageType', 'XPC!'],
    ['CFBundleShortVersionString', '$(MARKETING_VERSION)'],
    ['CFBundleVersion', '$(CURRENT_PROJECT_VERSION)'],
  ]
    .map(([key, value]) => `  <key>${key}</key>\n  <string>${value}</string>\n`)
    .join('') +
    '  <key>NSExtension</key>\n  <dict>\n    <key>NSExtensionPointIdentifier</key>\n    <string>com.apple.widgetkit-extension</string>\n  </dict>\n',
);
const ENTITLEMENTS = plist(
  `  <key>com.apple.security.application-groups</key>\n  <array>\n    <string>${GROUP}</string>\n  </array>\n`,
);

/**
 * The iPhone's home-screen widgets are a second small program inside the app.
 * This adds it to the generated Xcode project, and the group both share so the
 * widgets can read what the app leaves for them. Android's need no help: they
 * come with `modules/home-widget`.
 */
module.exports = function withHomeWidget(config) {
  config = withEntitlementsPlist(config, (result) => {
    const groups = result.modResults['com.apple.security.application-groups'] ?? [];
    result.modResults['com.apple.security.application-groups'] = [...new Set([...groups, GROUP])];
    return result;
  });

  return withXcodeProject(config, (result) => {
    const project = result.modResults;
    if (project.pbxTargetByName(NAME)) return result;

    const folder = path.join(result.modRequest.platformProjectRoot, NAME);
    fs.mkdirSync(folder, { recursive: true });
    for (const file of FILES) fs.copyFileSync(path.join(SOURCE, file), path.join(folder, file));
    fs.writeFileSync(path.join(folder, 'Info.plist'), INFO);
    fs.writeFileSync(path.join(folder, `${NAME}.entitlements`), ENTITLEMENTS);

    // Without these sections the library drops the link that builds the widgets with the app.
    const { objects } = project.hash.project;
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};

    const target = project.addTarget(NAME, 'app_extension', NAME, `${result.ios.bundleIdentifier}.widgets`);
    project.addBuildPhase([FILES[0]], 'PBXSourcesBuildPhase', 'Sources', target.uuid);
    project.addBuildPhase([FILES[1]], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);
    const group = project.addPbxGroup([...FILES, 'Info.plist', `${NAME}.entitlements`], NAME, NAME);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);

    const lists = project.pbxXCConfigurationList();
    const { buildConfigurations } = lists[target.pbxNativeTarget.buildConfigurationList];
    for (const { value } of buildConfigurations) {
      Object.assign(project.pbxXCBuildConfigurationSection()[value].buildSettings, {
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        CODE_SIGN_ENTITLEMENTS: `${NAME}/${NAME}.entitlements`,
        CODE_SIGN_STYLE: 'Automatic',
        CURRENT_PROJECT_VERSION: `"${result.ios.buildNumber ?? '1'}"`,
        GENERATE_INFOPLIST_FILE: 'NO',
        INFOPLIST_FILE: `${NAME}/Info.plist`,
        IPHONEOS_DEPLOYMENT_TARGET: '16.4',
        MARKETING_VERSION: `"${result.version}"`,
        SKIP_INSTALL: 'YES',
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"',
      });
    }
    return result;
  });
};
