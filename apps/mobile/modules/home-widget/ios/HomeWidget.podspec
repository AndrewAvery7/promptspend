Pod::Spec.new do |s|
  s.name           = 'HomeWidget'
  s.version        = '1.0.0'
  s.summary        = 'Hands the PromptSpend home-screen widgets what they show.'
  s.license        = 'MIT'
  s.author         = 'PromptSpend'
  s.homepage       = 'https://promptspend.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,swift}'
end
