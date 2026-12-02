source "https://rubygems.org"

gem "jekyll", "~> 3.9"
gem "webrick", "~> 1.7"   # Jekyll 3.9 needs it on Ruby 3
gem "kramdown-parser-gfm"

group :jekyll_plugins do
  gem "jekyll-email-protect"
end

# Windows only: time zone data, and file watching for `jekyll serve`
gem "tzinfo-data", platforms: [:mingw, :mswin, :x64_mingw, :jruby]
gem "wdm", "~> 0.2" if Gem.win_platform?
