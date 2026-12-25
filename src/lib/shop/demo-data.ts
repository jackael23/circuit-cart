/**
 * Sample catalog for DEMO MODE (no Supabase keys yet). Exported from the real seed
 * (supabase/seed.sql loaded into Postgres), so the shapes match src/types/db.ts exactly.
 * Regenerate after changing the seed: see README "Demo mode".
 */
import type { Category, Product } from '../../types/db';

export const demoCategories: Category[] = [
  {
    "id": 1,
    "name": "Audio",
    "slug": "audio",
    "sort_order": 1
  },
  {
    "id": 2,
    "name": "Chargers & Power",
    "slug": "chargers-power",
    "sort_order": 2
  },
  {
    "id": 3,
    "name": "Wearables",
    "slug": "wearables",
    "sort_order": 3
  },
  {
    "id": 4,
    "name": "Phone Accessories",
    "slug": "phone-accessories",
    "sort_order": 4
  },
  {
    "id": 5,
    "name": "Smart Home",
    "slug": "smart-home",
    "sort_order": 5
  },
  {
    "id": 6,
    "name": "Computer Accessories",
    "slug": "computer-accessories",
    "sort_order": 6
  }
];

export const demoProducts: Product[] = [
  {
    "id": "042a51b1-e1df-490f-a0b8-f8c11f01dde8",
    "slug": "alon-buds-lite",
    "name": "Alon Buds Lite",
    "brand": "Alon Audio",
    "description": "Light, simple earbuds for everyday calls and music.",
    "specs": {
      "Battery": "6 h (24 h with case)",
      "Bluetooth": "5.3",
      "Water resistance": "IPX4"
    },
    "price_cents": 99900,
    "compare_at_cents": null,
    "stock": 115,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.967074+00:00"
  },
  {
    "id": "09f78b2e-1226-4d57-8781-ab3c19812f33",
    "slug": "habi-tempered-glass-2-pack",
    "name": "Habi Tempered Glass 2-Pack",
    "brand": "Habi Gear",
    "description": "Two screen protectors with an easy install frame.",
    "specs": {
      "Pieces": "2",
      "Hardness": "9H"
    },
    "price_cents": 24900,
    "compare_at_cents": null,
    "stock": 400,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "0cbdd88f-e245-4162-9ad3-f524bd5927c3",
    "slug": "alon-boom-max-speaker",
    "name": "Alon Boom Max Speaker",
    "brand": "Alon Audio",
    "description": "Party speaker with deep bass and RGB lights.",
    "specs": {
      "Output": "30 W",
      "Battery": "20 h",
      "Water resistance": "IPX6"
    },
    "price_cents": 389900,
    "compare_at_cents": null,
    "stock": 9,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "21d2341c-939b-4dc8-9c7a-baedd6554eb5",
    "slug": "habi-braided-usb-c-cable-2m",
    "name": "Habi Braided USB-C Cable 2m",
    "brand": "Habi Gear",
    "description": "Strong braided cable for fast charging.",
    "specs": {
      "Data": "480 Mbps",
      "Power": "100 W",
      "Length": "2 m"
    },
    "price_cents": 29900,
    "compare_at_cents": null,
    "stock": 350,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "2277418c-41c1-4afb-a081-6ccf3fcaf07d",
    "slug": "alon-neckband-sport",
    "name": "Alon Neckband Sport",
    "brand": "Alon Audio",
    "description": "Sweat-proof neckband earphones for running and the gym.",
    "specs": {
      "Battery": "14 h",
      "Bluetooth": "5.2",
      "Water resistance": "IPX5"
    },
    "price_cents": 79900,
    "compare_at_cents": null,
    "stock": 64,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "2ded2956-f53a-47ab-aeee-aed055980328",
    "slug": "sinag-indoor-camera-2k",
    "name": "Sinag Indoor Camera 2K",
    "brand": "Sinag Home",
    "description": "Pan-and-tilt home camera with night vision and motion alerts.",
    "specs": {
      "Storage": "microSD up to 256 GB",
      "Resolution": "2K",
      "Night vision": "Yes"
    },
    "price_cents": 159900,
    "compare_at_cents": 189900,
    "stock": 55,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "3171c77b-9568-40a4-b5bf-c6644fec089f",
    "slug": "diwa-1080p-webcam",
    "name": "Diwa 1080p Webcam",
    "brand": "Diwa Tech",
    "description": "Full HD webcam with two mics and privacy cover.",
    "specs": {
      "Mics": "Dual",
      "Mount": "Clip + tripod thread",
      "Resolution": "1080p 30 fps"
    },
    "price_cents": 129900,
    "compare_at_cents": null,
    "stock": 40,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "3a69d237-8d4d-44ef-b003-88698ec18a2f",
    "slug": "kidlat-power-bank-20000-pd",
    "name": "Kidlat Power Bank 20000 PD",
    "brand": "Kidlat Power",
    "description": "High-capacity power bank with laptop charging.",
    "specs": {
      "Output": "65 W",
      "Display": "Battery %",
      "Capacity": "20,000 mAh"
    },
    "price_cents": 169900,
    "compare_at_cents": 199900,
    "stock": 60,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "3b7903ad-5e60-405b-8726-df52600016c8",
    "slug": "habi-selfie-stick-tripod",
    "name": "Habi Selfie Stick Tripod",
    "brand": "Habi Gear",
    "description": "Selfie stick that turns into a tripod, with remote.",
    "specs": {
      "Length": "Up to 1 m",
      "Remote": "Bluetooth"
    },
    "price_cents": 59900,
    "compare_at_cents": 79900,
    "stock": 75,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "469e08a5-afbf-406a-980a-1a6bfa17a8e4",
    "slug": "kidlat-power-station-300",
    "name": "Kidlat Power Station 300",
    "brand": "Kidlat Power",
    "description": "Portable power station for brownouts and camping.",
    "specs": {
      "Ports": "2x AC, 2x USB-C, 2x USB-A",
      "Capacity": "300 Wh",
      "AC output": "300 W"
    },
    "price_cents": 1299900,
    "compare_at_cents": 1499900,
    "stock": 5,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "527e2c68-edee-45e7-827f-c6ef3b9cc60d",
    "slug": "kidlat-65w-gan-charger",
    "name": "Kidlat 65W GaN Charger",
    "brand": "Kidlat Power",
    "description": "Small 3-port charger that can power a laptop and a phone at the same time.",
    "specs": {
      "Ports": "2x USB-C, 1x USB-A",
      "Output": "65 W max",
      "Technology": "GaN"
    },
    "price_cents": 159900,
    "compare_at_cents": 189900,
    "stock": 79,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.933445+00:00"
  },
  {
    "id": "5be2b120-8eed-4a0a-b9aa-e473ed452fc2",
    "slug": "tala-band-5",
    "name": "Tala Band 5",
    "brand": "Tala Wear",
    "description": "Fitness band for steps, sleep and heart rate.",
    "specs": {
      "Screen": "1.1\" AMOLED",
      "Battery": "Up to 14 days",
      "Water resistance": "5 ATM"
    },
    "price_cents": 129900,
    "compare_at_cents": null,
    "stock": 90,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "5d16f821-1d21-4c6c-8085-45bdcec92348",
    "slug": "sinag-led-strip-5m",
    "name": "Sinag LED Strip 5m",
    "brand": "Sinag Home",
    "description": "Color LED strip with music sync.",
    "specs": {
      "Length": "5 m",
      "Connection": "Wi-Fi + app"
    },
    "price_cents": 79900,
    "compare_at_cents": null,
    "stock": 95,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "5e3ba342-358c-4bb1-974c-69516b48bac1",
    "slug": "diwa-usb-c-hub-7-in-1",
    "name": "Diwa USB-C Hub 7-in-1",
    "brand": "Diwa Tech",
    "description": "Add HDMI, USB-A, SD card and charging to your laptop.",
    "specs": {
      "Ports": "HDMI 4K, 3x USB-A, SD, microSD, USB-C PD 100 W"
    },
    "price_cents": 149900,
    "compare_at_cents": null,
    "stock": 70,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "6fcfeefc-a65e-46b6-9e15-f49a17d624e6",
    "slug": "kidlat-20w-fast-charger",
    "name": "Kidlat 20W Fast Charger",
    "brand": "Kidlat Power",
    "description": "Fast USB-C charger for phones.",
    "specs": {
      "Ports": "1x USB-C",
      "Output": "20 W"
    },
    "price_cents": 44900,
    "compare_at_cents": null,
    "stock": 200,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "6fdd8312-8d1d-4170-a5ad-88cc79290129",
    "slug": "sinag-robot-vacuum-v1",
    "name": "Sinag Robot Vacuum V1",
    "brand": "Sinag Home",
    "description": "Robot vacuum with mopping and app map.",
    "specs": {
      "Mop": "Yes",
      "Battery": "150 min",
      "Suction": "3000 Pa"
    },
    "price_cents": 899900,
    "compare_at_cents": 1099900,
    "stock": 8,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "72291229-38cb-42b4-8e21-b855af58572e",
    "slug": "habi-clear-case",
    "name": "Habi Clear Case",
    "brand": "Habi Gear",
    "description": "Thin clear case with raised edges for the camera.",
    "specs": {
      "Material": "TPU",
      "Drop protection": "1.2 m"
    },
    "price_cents": 34900,
    "compare_at_cents": null,
    "stock": 250,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "76527cff-d751-45ec-ae7a-8b90a3fad463",
    "slug": "habi-phone-gimbal-g3",
    "name": "Habi Phone Gimbal G3",
    "brand": "Habi Gear",
    "description": "3-axis gimbal for smooth phone videos.",
    "specs": {
      "Axes": "3",
      "Battery": "8 h",
      "Tracking": "Face tracking app"
    },
    "price_cents": 349900,
    "compare_at_cents": null,
    "stock": 14,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "79f907af-d412-4a3c-bf09-15fcebd59ae0",
    "slug": "kidlat-magpad-wireless-charger",
    "name": "Kidlat MagPad Wireless Charger",
    "brand": "Kidlat Power",
    "description": "Magnetic wireless charging pad for phones.",
    "specs": {
      "Output": "15 W",
      "Connection": "USB-C"
    },
    "price_cents": 69900,
    "compare_at_cents": null,
    "stock": 3,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "7a89617b-4152-4e5e-9485-d77e5874f3c8",
    "slug": "habi-car-mount-magsafe",
    "name": "Habi Car Mount MagSafe",
    "brand": "Habi Gear",
    "description": "Magnetic car vent mount, one-hand use.",
    "specs": {
      "Mount": "Air vent",
      "Magnet": "N52"
    },
    "price_cents": 89900,
    "compare_at_cents": null,
    "stock": 45,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "7bc35908-bfb7-4f0e-a876-b68c8d34c3c1",
    "slug": "sinag-smart-plug",
    "name": "Sinag Smart Plug",
    "brand": "Sinag Home",
    "description": "Turn anything on or off from your phone, with energy tracking.",
    "specs": {
      "Max load": "16 A",
      "Connection": "Wi-Fi 2.4 GHz",
      "Energy monitor": "Yes"
    },
    "price_cents": 49900,
    "compare_at_cents": null,
    "stock": 180,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "822653d9-dc7f-4216-98e6-2f2ddb778519",
    "slug": "sinag-video-doorbell",
    "name": "Sinag Video Doorbell",
    "brand": "Sinag Home",
    "description": "See and talk to visitors from your phone.",
    "specs": {
      "Power": "Battery or wired",
      "Resolution": "1080p",
      "Field of view": "160°"
    },
    "price_cents": 279900,
    "compare_at_cents": null,
    "stock": 16,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "886841f4-65c1-4761-9053-80155b9514e0",
    "slug": "diwa-wireless-mouse-m2",
    "name": "Diwa Wireless Mouse M2",
    "brand": "Diwa Tech",
    "description": "Silent-click wireless mouse for work.",
    "specs": {
      "DPI": "Up to 4000",
      "Battery": "AA, up to 12 months",
      "Connection": "2.4 GHz + Bluetooth"
    },
    "price_cents": 69900,
    "compare_at_cents": null,
    "stock": 140,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "8cb485c0-5a3e-4006-92e2-2ea66e0801e1",
    "slug": "sinag-smart-bulb-rgb",
    "name": "Sinag Smart Bulb RGB",
    "brand": "Sinag Home",
    "description": "Wi-Fi bulb with 16 million colors, works with voice assistants.",
    "specs": {
      "Base": "E27",
      "Power": "9 W",
      "Connection": "Wi-Fi 2.4 GHz"
    },
    "price_cents": 39900,
    "compare_at_cents": null,
    "stock": 220,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "8efed155-872f-4092-806d-3c00e1df0253",
    "slug": "diwa-mechanical-keyboard-k75",
    "name": "Diwa Mechanical Keyboard K75",
    "brand": "Diwa Tech",
    "description": "75% hot-swap mechanical keyboard with Bluetooth and USB-C.",
    "specs": {
      "Layout": "75%",
      "Switches": "Hot-swap, linear",
      "Connection": "Bluetooth, 2.4 GHz, USB-C"
    },
    "price_cents": 289900,
    "compare_at_cents": 329900,
    "stock": 28,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "a5f9b452-dd5e-4cdb-90e6-bb4f3eadca92",
    "slug": "alon-boom-mini-speaker",
    "name": "Alon Boom Mini Speaker",
    "brand": "Alon Audio",
    "description": "Pocket speaker with a strap, loud enough for the beach.",
    "specs": {
      "Output": "5 W",
      "Battery": "12 h",
      "Water resistance": "IP67"
    },
    "price_cents": 149900,
    "compare_at_cents": null,
    "stock": 35,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "a636da8e-d2e9-4ae1-b931-27448b5fb18c",
    "slug": "habi-rugged-case",
    "name": "Habi Rugged Case",
    "brand": "Habi Gear",
    "description": "Tough case with a built-in kickstand.",
    "specs": {
      "Material": "TPU + PC",
      "Drop protection": "3 m"
    },
    "price_cents": 69900,
    "compare_at_cents": null,
    "stock": 110,
    "category_id": 4,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "a809714e-d7c5-4583-bf28-824dcf435cea",
    "slug": "tala-ring",
    "name": "Tala Ring",
    "brand": "Tala Wear",
    "description": "Smart ring for sleep and heart rate tracking, no screen.",
    "specs": {
      "Sizes": "7-12",
      "Battery": "Up to 6 days",
      "Material": "Titanium"
    },
    "price_cents": 599900,
    "compare_at_cents": null,
    "stock": 7,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "afab48a9-f87d-46e1-82c3-b36e067e18f1",
    "slug": "tala-watch-strap-silicone",
    "name": "Tala Watch Strap Silicone",
    "brand": "Tala Wear",
    "description": "Soft silicone strap, quick-release pins.",
    "specs": {
      "Width": "22 mm",
      "Colors": "Black, Blue, Green"
    },
    "price_cents": 29900,
    "compare_at_cents": null,
    "stock": 300,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "b0801245-07b9-40ac-99e8-2bfe0a6633a8",
    "slug": "diwa-portable-ssd-1tb",
    "name": "Diwa Portable SSD 1TB",
    "brand": "Diwa Tech",
    "description": "Pocket SSD with fast USB-C transfers.",
    "specs": {
      "Speed": "Up to 1050 MB/s",
      "Capacity": "1 TB",
      "Connection": "USB-C 3.2 Gen 2"
    },
    "price_cents": 449900,
    "compare_at_cents": 499900,
    "stock": 25,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "b9d01908-e5ed-47d5-aaef-03a34edd42a2",
    "slug": "kidlat-3-in-1-charging-stand",
    "name": "Kidlat 3-in-1 Charging Stand",
    "brand": "Kidlat Power",
    "description": "Charge your phone, earbuds and watch on one stand.",
    "specs": {
      "Input": "USB-C 30 W",
      "Output": "15 W phone + 5 W + 3 W"
    },
    "price_cents": 249900,
    "compare_at_cents": null,
    "stock": 22,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "d0e4f8af-2a92-4be2-952a-0bfed8897714",
    "slug": "alon-over-ear-700",
    "name": "Alon Over-Ear 700",
    "brand": "Alon Audio",
    "description": "Over-ear headphones with soft cushions and 40-hour battery.",
    "specs": {
      "Driver": "40 mm",
      "Weight": "250 g",
      "Battery": "40 h",
      "Noise cancelling": "Yes"
    },
    "price_cents": 429900,
    "compare_at_cents": 499900,
    "stock": 17,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.96307+00:00"
  },
  {
    "id": "d780c764-7427-4072-a7b2-7c7008059ea1",
    "slug": "sinag-air-purifier-mini",
    "name": "Sinag Air Purifier Mini",
    "brand": "Sinag Home",
    "description": "Quiet HEPA purifier for bedrooms.",
    "specs": {
      "Noise": "24 dB",
      "Filter": "H13 HEPA",
      "Room size": "Up to 20 m²"
    },
    "price_cents": 329900,
    "compare_at_cents": null,
    "stock": 2,
    "category_id": 5,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "d7ba3b6b-4556-4f36-8201-001a0bdf7bc7",
    "slug": "kidlat-power-bank-10000",
    "name": "Kidlat Power Bank 10000",
    "brand": "Kidlat Power",
    "description": "Slim 10,000 mAh power bank, charges a phone about twice.",
    "specs": {
      "Ports": "USB-C, USB-A",
      "Output": "22.5 W",
      "Capacity": "10,000 mAh"
    },
    "price_cents": 89900,
    "compare_at_cents": null,
    "stock": 150,
    "category_id": 2,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "dc1ad897-a828-4771-a9e6-190340a8900b",
    "slug": "diwa-laptop-stand",
    "name": "Diwa Laptop Stand",
    "brand": "Diwa Tech",
    "description": "Aluminum stand that lifts your screen to eye level.",
    "specs": {
      "Fits": "10-17\" laptops",
      "Material": "Aluminum",
      "Adjustable": "6 angles"
    },
    "price_cents": 89900,
    "compare_at_cents": null,
    "stock": 85,
    "category_id": 6,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "dcad1a9b-1608-4a02-b3ac-154530155d8c",
    "slug": "tala-watch-s2",
    "name": "Tala Watch S2",
    "brand": "Tala Wear",
    "description": "Smartwatch with AMOLED screen, GPS and 10-day battery.",
    "specs": {
      "GPS": "Built-in",
      "Screen": "1.43\" AMOLED",
      "Battery": "Up to 10 days",
      "Water resistance": "5 ATM"
    },
    "price_cents": 399900,
    "compare_at_cents": 449900,
    "stock": 30,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "e7973635-4c16-4f8c-b61b-bb0ed3d7a7d4",
    "slug": "alon-studio-usb-mic",
    "name": "Alon Studio USB Mic",
    "brand": "Alon Audio",
    "description": "Plug-and-play USB microphone for calls, streaming and podcasts.",
    "specs": {
      "Pattern": "Cardioid",
      "Connection": "USB-C",
      "Sample rate": "48 kHz"
    },
    "price_cents": 219900,
    "compare_at_cents": null,
    "stock": 4,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "efe7ddbf-81e0-46bf-860f-80c76a6fdb89",
    "slug": "alon-buds-pro-anc",
    "name": "Alon Buds Pro ANC",
    "brand": "Alon Audio",
    "description": "Wireless earbuds with active noise cancelling and a pocket-size charging case.",
    "specs": {
      "Battery": "8 h (32 h with case)",
      "Bluetooth": "5.3",
      "Noise cancelling": "Yes",
      "Water resistance": "IPX5"
    },
    "price_cents": 249900,
    "compare_at_cents": 299900,
    "stock": 42,
    "category_id": 1,
    "images": [],
    "is_active": true,
    "is_featured": true,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "fa772b9a-4a83-4085-bfbd-57419000b45e",
    "slug": "tala-watch-kids",
    "name": "Tala Watch Kids",
    "brand": "Tala Wear",
    "description": "Kids watch with GPS tracking and SOS button.",
    "specs": {
      "GPS": "Yes",
      "SIM": "Nano SIM (4G)",
      "Screen": "1.4\" touch"
    },
    "price_cents": 229900,
    "compare_at_cents": null,
    "stock": 0,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  },
  {
    "id": "fba6c6ac-2a53-410b-b2d8-8f3a2308f9d3",
    "slug": "tala-smart-glasses-audio",
    "name": "Tala Smart Glasses Audio",
    "brand": "Tala Wear",
    "description": "Glasses with open-ear speakers for calls and music.",
    "specs": {
      "Lens": "UV400",
      "Battery": "6 h",
      "Bluetooth": "5.3"
    },
    "price_cents": 479900,
    "compare_at_cents": 549900,
    "stock": 12,
    "category_id": 3,
    "images": [],
    "is_active": true,
    "is_featured": false,
    "created_at": "2026-12-11T09:57:50.405936+00:00",
    "updated_at": "2026-12-11T09:57:50.405936+00:00"
  }
];
