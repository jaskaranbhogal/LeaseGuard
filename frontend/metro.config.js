const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const fs = require('fs');
const path = require('path');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const { assetExts, sourceExts } = getDefaultConfig(__dirname).resolver;
const config = {
  transformer: {
    babelTransformerPath: require.resolve('react-native-svg-transformer'),
  },
  resolver: {
    resolveRequest(context, moduleName, platform) {
      const localConfig = path.join(__dirname, 'src/services/api.config.local.json');
      if (moduleName === './api.config.json' && fs.existsSync(localConfig)) {
        return {type: 'sourceFile', filePath: localConfig};
      }
      return context.resolveRequest(context, moduleName, platform);
    },
    assetExts: assetExts.filter(extension => extension !== 'svg'),
    sourceExts: [...sourceExts, 'svg'],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
