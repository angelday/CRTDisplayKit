# One-Call Canvas Example

Open /Examples/Browser/Convenience/ through the shared example server. [main.js](main.js) imports renderColodore from the public convenience entry: PNG → rendered canvas. It appends the returned element, owns file selection/error/status UI, and cancels superseded calls. The existing output stays visible if a new PNG or setting fails. Brightness is applied when Render is pressed; continuous controls belong to the controller/component rather than repeated one-shot decoding.

Save rendered PNG reads the current output pixels and passes an owned frame to the public encoder. No export scratch Canvas, palette mapper, or PNG codec is copied into the page. Copy index.html/main.js plus ../examples.css, ../example-ui.js, and ../sample.png to reuse it, adjusting the import map to the installed package or bundler and replacing the sample URL as desired.
