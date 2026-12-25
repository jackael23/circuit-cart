"""Generates supabase/seed.sql. Brands are made up (demo shop)."""
import json, re

CATS = [
    ("Audio", "audio"),
    ("Chargers & Power", "chargers-power"),
    ("Wearables", "wearables"),
    ("Phone Accessories", "phone-accessories"),
    ("Smart Home", "smart-home"),
    ("Computer Accessories", "computer-accessories"),
]

# (category slug, name, brand, price PHP, compare_at PHP or None, stock, featured, description, specs)
P = [
 ("audio","Alon Buds Pro ANC","Alon Audio",2499,2999,42,True,"Wireless earbuds with active noise cancelling and a pocket-size charging case.",{"Battery":"8 h (32 h with case)","Bluetooth":"5.3","Water resistance":"IPX5","Noise cancelling":"Yes"}),
 ("audio","Alon Buds Lite","Alon Audio",999,None,120,False,"Light, simple earbuds for everyday calls and music.",{"Battery":"6 h (24 h with case)","Bluetooth":"5.3","Water resistance":"IPX4"}),
 ("audio","Alon Over-Ear 700","Alon Audio",4299,4999,18,True,"Over-ear headphones with soft cushions and 40-hour battery.",{"Battery":"40 h","Driver":"40 mm","Noise cancelling":"Yes","Weight":"250 g"}),
 ("audio","Alon Neckband Sport","Alon Audio",799,None,64,False,"Sweat-proof neckband earphones for running and the gym.",{"Battery":"14 h","Bluetooth":"5.2","Water resistance":"IPX5"}),
 ("audio","Alon Boom Mini Speaker","Alon Audio",1499,None,35,False,"Pocket speaker with a strap, loud enough for the beach.",{"Battery":"12 h","Output":"5 W","Water resistance":"IP67"}),
 ("audio","Alon Boom Max Speaker","Alon Audio",3899,None,9,False,"Party speaker with deep bass and RGB lights.",{"Battery":"20 h","Output":"30 W","Water resistance":"IPX6"}),
 ("audio","Alon Studio USB Mic","Alon Audio",2199,None,4,False,"Plug-and-play USB microphone for calls, streaming and podcasts.",{"Pattern":"Cardioid","Connection":"USB-C","Sample rate":"48 kHz"}),

 ("chargers-power","Kidlat 65W GaN Charger","Kidlat Power",1599,1899,80,True,"Small 3-port charger that can power a laptop and a phone at the same time.",{"Output":"65 W max","Ports":"2x USB-C, 1x USB-A","Technology":"GaN"}),
 ("chargers-power","Kidlat 20W Fast Charger","Kidlat Power",449,None,200,False,"Fast USB-C charger for phones.",{"Output":"20 W","Ports":"1x USB-C"}),
 ("chargers-power","Kidlat Power Bank 10000","Kidlat Power",899,None,150,False,"Slim 10,000 mAh power bank, charges a phone about twice.",{"Capacity":"10,000 mAh","Output":"22.5 W","Ports":"USB-C, USB-A"}),
 ("chargers-power","Kidlat Power Bank 20000 PD","Kidlat Power",1699,1999,60,False,"High-capacity power bank with laptop charging.",{"Capacity":"20,000 mAh","Output":"65 W","Display":"Battery %"}),
 ("chargers-power","Kidlat MagPad Wireless Charger","Kidlat Power",699,None,3,False,"Magnetic wireless charging pad for phones.",{"Output":"15 W","Connection":"USB-C"}),
 ("chargers-power","Kidlat 3-in-1 Charging Stand","Kidlat Power",2499,None,22,False,"Charge your phone, earbuds and watch on one stand.",{"Output":"15 W phone + 5 W + 3 W","Input":"USB-C 30 W"}),
 ("chargers-power","Kidlat Power Station 300","Kidlat Power",12999,14999,5,True,"Portable power station for brownouts and camping.",{"Capacity":"300 Wh","AC output":"300 W","Ports":"2x AC, 2x USB-C, 2x USB-A"}),

 ("wearables","Tala Watch S2","Tala Wear",3999,4499,30,True,"Smartwatch with AMOLED screen, GPS and 10-day battery.",{"Screen":"1.43\" AMOLED","Battery":"Up to 10 days","GPS":"Built-in","Water resistance":"5 ATM"}),
 ("wearables","Tala Band 5","Tala Wear",1299,None,90,False,"Fitness band for steps, sleep and heart rate.",{"Screen":"1.1\" AMOLED","Battery":"Up to 14 days","Water resistance":"5 ATM"}),
 ("wearables","Tala Watch Kids","Tala Wear",2299,None,0,False,"Kids watch with GPS tracking and SOS button.",{"Screen":"1.4\" touch","GPS":"Yes","SIM":"Nano SIM (4G)"}),
 ("wearables","Tala Ring","Tala Wear",5999,None,7,False,"Smart ring for sleep and heart rate tracking, no screen.",{"Battery":"Up to 6 days","Sizes":"7-12","Material":"Titanium"}),
 ("wearables","Tala Watch Strap Silicone","Tala Wear",299,None,300,False,"Soft silicone strap, quick-release pins.",{"Width":"22 mm","Colors":"Black, Blue, Green"}),
 ("wearables","Tala Smart Glasses Audio","Tala Wear",4799,5499,12,False,"Glasses with open-ear speakers for calls and music.",{"Battery":"6 h","Lens":"UV400","Bluetooth":"5.3"}),

 ("phone-accessories","Habi Clear Case","Habi Gear",349,None,250,False,"Thin clear case with raised edges for the camera.",{"Material":"TPU","Drop protection":"1.2 m"}),
 ("phone-accessories","Habi Rugged Case","Habi Gear",699,None,110,False,"Tough case with a built-in kickstand.",{"Material":"TPU + PC","Drop protection":"3 m"}),
 ("phone-accessories","Habi Tempered Glass 2-Pack","Habi Gear",249,None,400,False,"Two screen protectors with an easy install frame.",{"Hardness":"9H","Pieces":"2"}),
 ("phone-accessories","Habi Braided USB-C Cable 2m","Habi Gear",299,None,350,False,"Strong braided cable for fast charging.",{"Length":"2 m","Power":"100 W","Data":"480 Mbps"}),
 ("phone-accessories","Habi Car Mount MagSafe","Habi Gear",899,None,45,False,"Magnetic car vent mount, one-hand use.",{"Mount":"Air vent","Magnet":"N52"}),
 ("phone-accessories","Habi Selfie Stick Tripod","Habi Gear",599,799,75,False,"Selfie stick that turns into a tripod, with remote.",{"Length":"Up to 1 m","Remote":"Bluetooth"}),
 ("phone-accessories","Habi Phone Gimbal G3","Habi Gear",3499,None,14,True,"3-axis gimbal for smooth phone videos.",{"Axes":"3","Battery":"8 h","Tracking":"Face tracking app"}),

 ("smart-home","Sinag Smart Bulb RGB","Sinag Home",399,None,220,False,"Wi-Fi bulb with 16 million colors, works with voice assistants.",{"Power":"9 W","Base":"E27","Connection":"Wi-Fi 2.4 GHz"}),
 ("smart-home","Sinag Smart Plug","Sinag Home",499,None,180,False,"Turn anything on or off from your phone, with energy tracking.",{"Max load":"16 A","Energy monitor":"Yes","Connection":"Wi-Fi 2.4 GHz"}),
 ("smart-home","Sinag Indoor Camera 2K","Sinag Home",1599,1899,55,True,"Pan-and-tilt home camera with night vision and motion alerts.",{"Resolution":"2K","Night vision":"Yes","Storage":"microSD up to 256 GB"}),
 ("smart-home","Sinag Video Doorbell","Sinag Home",2799,None,16,False,"See and talk to visitors from your phone.",{"Resolution":"1080p","Power":"Battery or wired","Field of view":"160°"}),
 ("smart-home","Sinag LED Strip 5m","Sinag Home",799,None,95,False,"Color LED strip with music sync.",{"Length":"5 m","Connection":"Wi-Fi + app"}),
 ("smart-home","Sinag Robot Vacuum V1","Sinag Home",8999,10999,8,True,"Robot vacuum with mopping and app map.",{"Suction":"3000 Pa","Battery":"150 min","Mop":"Yes"}),
 ("smart-home","Sinag Air Purifier Mini","Sinag Home",3299,None,2,False,"Quiet HEPA purifier for bedrooms.",{"Room size":"Up to 20 m²","Filter":"H13 HEPA","Noise":"24 dB"}),

 ("computer-accessories","Diwa Mechanical Keyboard K75","Diwa Tech",2899,3299,28,True,"75% hot-swap mechanical keyboard with Bluetooth and USB-C.",{"Layout":"75%","Switches":"Hot-swap, linear","Connection":"Bluetooth, 2.4 GHz, USB-C"}),
 ("computer-accessories","Diwa Wireless Mouse M2","Diwa Tech",699,None,140,False,"Silent-click wireless mouse for work.",{"DPI":"Up to 4000","Battery":"AA, up to 12 months","Connection":"2.4 GHz + Bluetooth"}),
 ("computer-accessories","Diwa USB-C Hub 7-in-1","Diwa Tech",1499,None,70,False,"Add HDMI, USB-A, SD card and charging to your laptop.",{"Ports":"HDMI 4K, 3x USB-A, SD, microSD, USB-C PD 100 W"}),
 ("computer-accessories","Diwa 1080p Webcam","Diwa Tech",1299,None,40,False,"Full HD webcam with two mics and privacy cover.",{"Resolution":"1080p 30 fps","Mics":"Dual","Mount":"Clip + tripod thread"}),
 ("computer-accessories","Diwa Laptop Stand","Diwa Tech",899,None,85,False,"Aluminum stand that lifts your screen to eye level.",{"Material":"Aluminum","Fits":"10-17\" laptops","Adjustable":"6 angles"}),
 ("computer-accessories","Diwa Portable SSD 1TB","Diwa Tech",4499,4999,25,False,"Pocket SSD with fast USB-C transfers.",{"Capacity":"1 TB","Speed":"Up to 1050 MB/s","Connection":"USB-C 3.2 Gen 2"}),
]

def slug(s): return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
def q(s): return "'" + s.replace("'", "''") + "'"

assert len(P) == 40
slugs = [slug(p[1]) for p in P]
assert len(set(slugs)) == len(slugs)

out = ["-- Circuit Cart demo data (made-up brands). Generated by scripts/make_seed.py",
       "-- Images are empty on purpose: upload real images in /admin (bucket product-images).",
       "begin;", ""]
out.append("insert into public.categories (name, slug, sort_order) values")
out.append(",\n".join(f"  ({q(n)}, {q(s)}, {i+1})" for i, (n, s) in enumerate(CATS)) + "\non conflict (slug) do nothing;\n")
rows = []
for (cat, name, brand, price, cmp, stock, feat, desc, specs), s in zip(P, slugs):
    rows.append("  (" + ", ".join([
        q(s), q(name), q(brand), q(desc), q(json.dumps(specs, ensure_ascii=False)) + "::jsonb",
        str(price*100), str(cmp*100) if cmp else "null", str(stock),
        f"(select id from public.categories where slug = {q(cat)})",
        "true" if feat else "false"]) + ")")
out.append("insert into public.products (slug, name, brand, description, specs, price_cents, compare_at_cents, stock, category_id, is_featured) values")
out.append(",\n".join(rows) + "\non conflict (slug) do nothing;\n")
out.append("commit;")
open("supabase/seed.sql", "w", encoding="utf-8").write("\n".join(out) + "\n")
print("products:", len(P))
