require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'FrontierPlayer'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = 'https://github.com/HOboGoblin45/trailer-roulette-ios'
  s.author = { 'Charlie Cresci' => 'crescicharles@gmail.com' }
  s.source = { git: 'https://github.com/HOboGoblin45/trailer-roulette-ios.git', tag: s.version.to_s }
  s.source_files = 'ios/Plugin/**/*.{swift,h,m}'
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.9'
  s.frameworks = 'AVFoundation', 'AVKit', 'MediaPlayer'

  # Ads are compiled in only when the build asks for them: FRONTIER_ADS=1 at
  # `pod install`. Without it the IMA SDK is not in the app, its privacy
  # manifest does not reach Apple's privacy report, and playAdBreak answers
  # "unavailable". AdBreakPlayer.swift is wrapped in
  # `#if canImport(GoogleInteractiveMediaAds)` for exactly this reason.
  # Version: the newest on CocoaPods trunk on 2026-12-05 (SPM has 3.34.1).
  if ENV['FRONTIER_ADS'] == '1'
    s.dependency 'GoogleAds-IMA-iOS-SDK', '~> 3.33'
  end
end
