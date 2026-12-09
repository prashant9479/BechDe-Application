const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Prevents Windows MAX_PATH (260-char) Ninja errors during React Native
 * New Architecture CMake builds by lowering CMAKE_OBJECT_PATH_MAX and
 * using a short staging directory.
 */
module.exports = function withShortCmakePaths(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      contents = contents.replace(
        'buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL"',
        `externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=235"
            }
        }
        buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL"`
      );
    }

    if (!contents.includes('buildStagingDirectory')) {
      contents = contents.replace(
        "namespace 'com.bechde.app'",
        `namespace 'com.bechde.app'
    externalNativeBuild {
        cmake {
            buildStagingDirectory = file("\${rootDir}/../.c")
        }
    }`
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });
};
