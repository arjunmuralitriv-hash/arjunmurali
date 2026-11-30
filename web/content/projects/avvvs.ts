// Converted from docs/content/case-studies/short/avvvs.json (modified 2026-11-30T01:14:28.881Z). Copy is verbatim.
// `sources` and `open` are working notes and are never rendered.
import type { Project } from './types';

export const avvvs = {
  "slug": "avvvs",
  "name": "AVVVS",
  "descriptor": "Ayurveda and healthcare digital ecosystem",
  "industry": "Ayurveda and healthcare",
  "type": "Website, clinic booking and store",
  "status": "[status]",
  "summary": "Three connected websites for AVVVS, a Kozhikode Ayurvedic medicine maker founded in 1921: a film-led main site, a clinic site and a medicine store.",
  "challenge": null,
  "built": [
    {
      "title": "A history told through scroll",
      "text": "The home page tells the maker's story as one scroll-driven film, smooth on Android phones too."
    },
    {
      "title": "Consultations booked online",
      "text": "Patients book video consultations in open slots, with calendar invitations sent automatically and double booking blocked."
    },
    {
      "title": "A medicine store on Shopify",
      "text": "Shop by concern, form or name, with search that forgives misspellings, password-free sign-in and prescription upload."
    },
    {
      "title": "Security reviewed, prescriptions expire",
      "text": "Prescriptions are deleted after 30 days; a security review found no critical or high issues."
    }
  ],
  "standout": {
    "figure": "11.6 MB to 3.9 MB",
    "label": "First-visit page weight on desktop, after optimisation"
  },
  "stack": [
    "Next.js",
    "React",
    "TypeScript",
    "Shopify",
    "PostgreSQL",
    "Three.js",
    "GSAP",
    "Vercel"
  ],
  "method": "Built with an AI-assisted development workflow, from first commit on 7 November 2026 to the release commit on 23 November.",
  "images": [
    {
      "label": "Home page film mid-scroll, desktop",
      "ratio": "16:9"
    },
    {
      "label": "Clinic consultation booking, choosing a slot, phone",
      "ratio": "9:19.5"
    },
    {
      "label": "Store search results for a concern, desktop",
      "ratio": "16:10"
    }
  ],
  "sources": {
    "summary": [
      "E1",
      "E2"
    ],
    "built": [
      [
        "E13",
        "E19"
      ],
      [
        "E29",
        "E31"
      ],
      [
        "E39",
        "E40"
      ],
      [
        "E33",
        "E42"
      ]
    ],
    "standout": [
      "E21"
    ],
    "method": [
      "E3",
      "E8",
      "E10"
    ]
  },
  "open": [
    "Status: confirm 'Delivered' and the handover date; are avvvs.com, clinic.avvvs.com and shop.avvvs.com running this code today?",
    "The business problem in the client's words, and why three sites (no evidence yet, so 'challenge' is null).",
    "Contributors: photography, medical copy, film. The film clips were generated with third-party AI tools; how should that be described?",
    "Are consultations, Razorpay payments and store orders in real use? Any outcome the client will let you publish?",
    "The page-weight figure is as recorded in a commit message, not re-measured on the live site; re-measure before launch if possible.",
    "Permission to name AVVVS and show the work; logo, preview reel and screen recordings of all three sites.",
    "Do you have a baseline (an earlier comparable project or a quote) if you want speed compared with conventional development?"
  ]
} satisfies Project;
