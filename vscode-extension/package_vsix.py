import json
import os
import xml.sax.saxutils as x
import zipfile

root = os.path.dirname(os.path.abspath(__file__))
pkg = json.loads(open(os.path.join(root, "package.json"), encoding="utf-8").read())
vsix = os.path.join(root, f"{pkg['name']}-{pkg['version']}.vsix")

manifest = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{x.escape(pkg['name'])}" Version="{x.escape(pkg['version'])}" Publisher="{x.escape(pkg['publisher'])}" />
    <DisplayName>{x.escape(pkg['displayName'])}</DisplayName>
    <Description xml:space="preserve">{x.escape(pkg['description'])}</Description>
    <Tags>ai,prompt,enhancer,ollama,qwen</Tags>
    <Categories>Other</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{x.escape(pkg['engines']['vscode'])}" />
      <Property Id="Microsoft.VisualStudio.Services.Icons.Default" Value="extension/{x.escape(pkg['icon'])}" />
    </Properties>
    <Icon>extension/{x.escape(pkg['icon'])}</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/{x.escape(pkg['icon'])}" Addressable="true" />
  </Assets>
</PackageManifest>"""

ctypes = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".mjs" ContentType="application/javascript" />
  <Default Extension=".css" ContentType="text/css" />
  <Default Extension=".svg" ContentType="image/svg+xml" />
  <Default Extension=".png" ContentType="image/png" />
  <Default Extension=".md" ContentType="text/markdown" />
  <Default Extension=".py" ContentType="text/plain" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>"""

with zipfile.ZipFile(vsix, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", ctypes)
    z.writestr("extension.vsixmanifest", manifest)
    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            if fn.endswith(".vsix") or fn == "package_vsix.py":
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            z.write(full, f"extension/{rel}")

print("BUILT:", vsix)
