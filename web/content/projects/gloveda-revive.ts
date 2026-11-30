// Converted from docs/content/case-studies/short/gloveda-revive.json (modified 2026-11-30T01:14:28.883Z). Copy is verbatim.
// `sources` and `open` are working notes and are never rendered.
import type { Project } from './types';

export const glovedaRevive = {
  "slug": "gloveda-revive",
  "name": "Gloveda Revive",
  "descriptor": "Ayur-Medi cosmetic clinic website and admin panel",
  "industry": "Ayurvedic cosmetic clinics",
  "type": "Website and admin panel",
  "status": "[status]",
  "summary": "A website and staff admin panel for Gloveda Revive's clinics: treatments, clinic pages with booking, and partnership enquiries.",
  "challenge": null,
  "built": [
    {
      "title": "Clinics managed by staff",
      "text": "Staff add, edit and publish clinic pages; changes reach the site and sitemap on the next request, without a redeploy."
    },
    {
      "title": "Enquiries in one place",
      "text": "Partnership enquiries arrive in the admin panel and move from new to contacted to closed."
    },
    {
      "title": "Guarded sign-in, recorded changes",
      "text": "Admin sign-in is rate-limited and sessions can be revoked; every admin action is written to an audit log."
    },
    {
      "title": "Clear to search engines",
      "text": "Each clinic and treatment carries structured data, with a sitemap and a summary file for AI assistants."
    }
  ],
  "standout": {
    "figure": "41 pages",
    "label": "Pre-generated in the recorded production build"
  },
  "stack": [
    "Next.js",
    "React",
    "TypeScript",
    "Tailwind CSS",
    "Drizzle ORM",
    "PostgreSQL",
    "Vercel"
  ],
  "method": "Built with an AI-assisted development workflow: website and admin panel in six commits over 27 and 28 November 2026.",
  "images": [
    {
      "label": "Clinic page with booking, desktop",
      "ratio": "16:10"
    },
    {
      "label": "Admin enquiries list with test data, desktop",
      "ratio": "16:10"
    },
    {
      "label": "Treatment page, phone",
      "ratio": "9:19.5"
    }
  ],
  "sources": {
    "summary": [
      "E6",
      "E13",
      "E15"
    ],
    "built": [
      [
        "E16",
        "E21"
      ],
      [
        "E16"
      ],
      [
        "E20",
        "E23",
        "E24"
      ],
      [
        "E26",
        "E27"
      ]
    ],
    "standout": [
      "E30"
    ],
    "method": [
      "E1",
      "E3",
      "E5"
    ]
  },
  "open": [
    "Status: is the site live, on which domain? Only a Vercel project link exists; no production URL is recorded.",
    "Who commissioned the work, and may the brand be named? The business problem (no evidence yet, so 'challenge' is null).",
    "Seven compliance gaps are open and the legal pages are drafts; the short version makes no compliance claim, and should not until they are closed.",
    "Who owns the photography and brochure assets used on the site?",
    "Permission and screenshots of the public site and the admin panel (test data).",
    "Do you have a baseline if you want speed compared with conventional development?"
  ]
} satisfies Project;
