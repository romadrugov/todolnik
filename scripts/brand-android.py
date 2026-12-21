"""Generate Android launcher and splash assets from the canonical Todolnik logo."""
from pathlib import Path
from PIL import Image
import xml.etree.ElementTree as ET

res = Path("android/app/src/main/res")
logo = Image.open("public/icon-512.png").convert("RGBA")
logo = logo.crop(logo.getbbox())
background = "#1C1B1F"
densities = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

def centered(size, logo_width, bg):
    canvas = Image.new("RGBA", size, bg)
    scale = min(logo_width / logo.width, logo_width / logo.height)
    mark = logo.resize((round(logo.width * scale), round(logo.height * scale)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(mark, ((size[0] - mark.width) // 2, (size[1] - mark.height) // 2))
    return canvas

for density, scale in densities.items():
    directory = res / f"mipmap-{density}"
    directory.mkdir(exist_ok=True)
    legacy = round(48 * scale)
    adaptive = round(108 * scale)
    for name in ("ic_launcher", "ic_launcher_round"):
        centered((legacy, legacy), round(legacy * .76), background).save(directory / f"{name}.png")
    centered((adaptive, adaptive), round(adaptive * .58), (0, 0, 0, 0)).save(directory / "ic_launcher_foreground.png")

# The default template contains the Capacitor drawing in old splash resources.
for splash in res.glob("drawable*/splash.png"):
    with Image.open(splash) as image:
        size = image.size
    centered(size, round(min(size) * .30), background).save(splash)

# Android 12+ system splash uses the branded drawable, not the template logo.
vector = res / "drawable-v24/ic_launcher_foreground.xml"
if vector.exists():
    vector.unlink()
bg_path = res / "values/ic_launcher_background.xml"
tree = ET.parse(bg_path)
tree.getroot().find("color").text = background
tree.write(bg_path, encoding="utf-8", xml_declaration=True)
styles = res / "values/styles.xml"
tree = ET.parse(styles)
root = tree.getroot()
launch = root.find("./style[@name='AppTheme.NoActionBarLaunch']")
if launch is None:
    raise SystemExit("Missing launch theme in generated Capacitor project")
for key, value in {
    "windowSplashScreenBackground": "@color/ic_launcher_background",
    "windowSplashScreenAnimatedIcon": "@mipmap/ic_launcher",
    "postSplashScreenTheme": "@style/AppTheme.NoActionBar",
}.items():
    node = launch.find(f"./item[@name='{key}']")
    if node is None:
        node = ET.SubElement(launch, "item", {"name": key})
    node.text = value
tree.write(styles, encoding="utf-8", xml_declaration=True)
