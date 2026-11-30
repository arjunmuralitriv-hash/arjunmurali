// Converted from docs/content/case-studies/short/neelagiri-heritage.json (modified 2026-11-30T01:14:28.883Z). Copy is verbatim.
// `sources` and `open` are working notes and are never rendered.
import type { Project } from './types';

export const neelagiriHeritage = {
  "slug": "neelagiri-heritage",
  "name": "Neelagiri Heritage",
  "descriptor": "Hotel website and booking engine integration",
  "industry": "Hospitality",
  "type": "Hotel website and booking engine integration",
  "status": "[status]",
  "summary": "The website of Neelagiri Heritage, a hotel in Kozhikode, Kerala, connected to the hotel's own booking engine.",
  "challenge": null,
  "built": [
    {
      "title": "Booking without retyping dates",
      "text": "Guests choose dates and party size on the site and arrive at the booking engine with their dates already filled in."
    },
    {
      "title": "Rooms, heritage and the city",
      "text": "Pages for each room category, the building's history as Neelagiri Lodge, wellness, and a guide to Kozhikode."
    },
    {
      "title": "Enquiries straight to WhatsApp",
      "text": "The enquiry form gathers the stay details and opens a WhatsApp conversation with them already written."
    },
    {
      "title": "Built for phones and search",
      "text": "Compressed images, layouts that adapt to any screen, and structured data and social previews for every page."
    }
  ],
  "standout": null,
  "stack": [
    "Next.js",
    "React",
    "CSS Modules",
    "Framer Motion"
  ],
  "method": "Built with an AI-assisted development workflow between July and September 2026, covering the pages, motion, responsive layout and search set-up.",
  "images": [
    {
      "label": "Home page with booking bar, desktop",
      "ratio": "16:10"
    },
    {
      "label": "Room page, phone",
      "ratio": "9:19.5"
    },
    {
      "label": "Heritage page, desktop",
      "ratio": "16:10"
    }
  ],
  "sources": {
    "summary": [
      "E4",
      "E40",
      "E44 (Arjun's statement)"
    ],
    "built": [
      [
        "E42",
        "E44 (Arjun's statement)"
      ],
      [
        "E5",
        "E10",
        "E12"
      ],
      [
        "E13"
      ],
      [
        "E18",
        "E21",
        "E22"
      ]
    ],
    "standout": [],
    "method": [
      "E1",
      "E2",
      "E20",
      "E21",
      "E22"
    ]
  },
  "open": [
    "Status: the site is live at neelagiriheritage.com; confirm 'Delivered' and the go-live date.",
    "Your formal relationship to the hotel and the dates of the work.",
    "Where is the website source code now? It is no longer on this computer.",
    "The business problem before the site (no evidence yet, so 'challenge' is null). Was the booking engine already chosen?",
    "No verified figure was strong enough for 'standout'; a Lighthouse run on the live site could supply one.",
    "Permission to name the hotel; how to show the logo lock-up, which carries a second organisation's mark.",
    "Do you have a baseline if you want speed compared with conventional development?"
  ]
} satisfies Project;
