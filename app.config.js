// Only registered iOS builds need Google's reversed client ID as a URL scheme.
module.exports = ({ config }) => {
  const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_ID;
  if (ios) {
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(ios)) throw Error('Invalid Google iOS client ID');
    config.plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: ios.split('.').reverse().join('.') }]);
  }
  return config;
};
