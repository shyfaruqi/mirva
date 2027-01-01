module.exports = ({ config }) => {
  const id = process.env.EXPO_PUBLIC_GOOGLE_IOS_ID;
  if (id) {
    config.plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: id.split('.').reverse().join('.') }]);
  }
  return config;
};
