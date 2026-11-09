from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "brand-assets" / "Pleng-logo.jpeg"
OUTPUT = ROOT / "public" / "icons"
SIZES = [192, 512]
BACKGROUND = (255, 255, 255, 255)

def generate_icon(size: int):
    if not SOURCE.exists():
        raise FileNotFoundError(
            f"Logo not found: {SOURCE}\n"
            "Place Pleng-logo.jpeg inside brand-assets."
        )
    
    OUTPUT.mkdir(parents=True, exist_ok=True)
    
    with Image.open(SOURCE) as original:
        image = ImageOps.exif_transpose(original).convert("RGBA")
        
    # Keep the complete logo visible with safe space around it.
    padding = int(size * 0.18)
    available_size = size - (padding * 2)
    
    image.thumbnail(
        (available_size, available_size),
        Image.Resampling.LANCZOS
    )
    
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    x = (size - image.width) // 2
    y = (size - image.height) // 2
    canvas.alpha_composite(image, (x, y))
    
    output_file = OUTPUT / f"icon-{size}.png"
    canvas.convert("RGB").save(output_file, "PNG", optimize=True)
    print(f"Created: {output_file}")

if __name__ == "__main__":
    for size in SIZES:
        generate_icon(size)
    print("PLENG PWA icons generated successfully.")
