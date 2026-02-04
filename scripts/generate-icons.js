// Script to generate PWA icons from SVG
// Requires: npm install sharp (or use online converter)

const fs = require('fs');
const path = require('path');

// For now, we'll create a simple script that can be run with sharp
// If sharp is not installed, user can use online converter or install it

console.log(`
To generate PNG icons for PWA, you have two options:

OPTION 1: Install sharp and run this script
  npm install sharp
  node generate-icons.js

OPTION 2: Use online converter
  1. Go to https://convertio.co/svg-png/ or https://cloudconvert.com/svg-to-png
  2. Upload icon.svg
  3. Convert to PNG with sizes 192x192 and 512x512
  4. Save as icon-192.png and icon-512.png in project root

OPTION 3: Use macOS Preview
  1. Open icon.svg in Preview
  2. Export as PNG with 192x192 and 512x512 sizes
  3. Save as icon-192.png and icon-512.png

The icons are needed for PWA installation on mobile devices and desktop.
`);

// Check if sharp is available
try {
  const sharp = require('sharp');
  
  const svgPath = path.join(__dirname, 'icon.svg');
  const output192 = path.join(__dirname, 'icon-192.png');
  const output512 = path.join(__dirname, 'icon-512.png');
  
  if (fs.existsSync(svgPath)) {
    console.log('Generating icons...');
    
    sharp(svgPath)
      .resize(192, 192)
      .png()
      .toFile(output192)
      .then(() => {
        console.log('✓ Created icon-192.png');
        
        return sharp(svgPath)
          .resize(512, 512)
          .png()
          .toFile(output512);
      })
      .then(() => {
        console.log('✓ Created icon-512.png');
        console.log('\n✅ All icons generated successfully!');
      })
      .catch(err => {
        console.error('Error generating icons:', err);
        console.log('\nPlease use one of the alternative methods above.');
      });
  } else {
    console.error('icon.svg not found!');
  }
} catch (e) {
  console.log('Sharp not installed. Please use one of the alternative methods above.');
}

