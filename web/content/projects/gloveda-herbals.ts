// Converted from docs/content/case-studies/short/gloveda-herbals.json (modified 2026-11-30T01:14:28.881Z). Copy is verbatim.
// `sources` and `open` are working notes and are never rendered.
import type { Project } from './types';

export const glovedaHerbals = {
  "slug": "gloveda-herbals",
  "name": "Gloveda Herbals",
  "descriptor": "D2C skincare and digital brand experience",
  "industry": "Skincare and personal care",
  "type": "Brand site and online shop",
  "status": "In progress",
  "summary": "A brand site and new shop front for Gloveda Herbals' skincare range, built on the brand's existing Shopify store.",
  "challenge": null,
  "built": [
    {
      "title": "A product film driven by scroll",
      "text": "A 593-frame film plays on scroll, built from 3D models of the real packs and labels."
    },
    {
      "title": "One source of truth",
      "text": "Catalogue, prices, stock, reviews and journal come live from the existing Shopify store, never copied by hand."
    },
    {
      "title": "Accounts and checkout",
      "text": "Customers sign in, see orders and edit addresses; the bag hands over to the existing GoKwik checkout."
    },
    {
      "title": "Analytics only with consent",
      "text": "Tracking loads only after the visitor accepts; shopping events reach Google Analytics in its standard format."
    }
  ],
  "standout": {
    "figure": "17.4 MB to 3.4 MB",
    "label": "Data an idle phone visit loads, after reworking the film loader"
  },
  "stack": [
    "Next.js",
    "React",
    "TypeScript",
    "Tailwind CSS",
    "Shopify",
    "GSAP",
    "Blender",
    "Vercel"
  ],
  "method": "Built with an AI-assisted development workflow: 25 commits from 23 to 29 November 2026.",
  "images": [
    {
      "label": "Scroll film frame with product packs, desktop",
      "ratio": "16:9"
    },
    {
      "label": "Product page with price and Buy now, phone",
      "ratio": "9:19.5"
    },
    {
      "label": "Shop home or collection page, desktop",
      "ratio": "16:10"
    }
  ],
  "sources": {
    "summary": [
      "E8",
      "E14"
    ],
    "built": [
      [
        "E40",
        "E47",
        "E49"
      ],
      [
        "E22",
        "E26",
        "E27"
      ],
      [
        "E23",
        "E24"
      ],
      [
        "E32"
      ]
    ],
    "standout": [
      "E43"
    ],
    "method": [
      "E1",
      "E3"
    ]
  },
  "open": [
    "Status: is herbals.gloveda.co launched? Has checkout moved to checkout.herbals.gloveda.co, and are customer-account keys in Vercel?",
    "The business problem, and the reason for splitting into a brand site and a shop (no evidence yet, so 'challenge' is null).",
    "Who made the film, renders and storyboards? Were AI video tools used?",
    "May the '105 years' heritage and the AVVVS connection be mentioned?",
    "Permission to show the logo, packaging, film and screenshots; any results after launch.",
    "Do you have a baseline if you want speed compared with conventional development?"
  ]
} satisfies Project;
