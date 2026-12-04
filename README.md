# misfit

**dress like yourself.**

misfit is an AI style app. You upload a selfie and a full body photo, and it tells you your colour season and Kibbe body type. Then it scores every piece in your wardrobe against both.

**Live:** https://misfitapp.com

## Why I built it

I wanted to know if AI could give honest style advice. Before building anything, I ran a 55 person discovery study: only 13% fully trusted the colour and body type tools they had tried. So trust became the product.

## What makes it different

* **It admits when it isn't sure.** Every result comes with a confidence level (clear, borderline or unclear), and borderline results show both possible types.
* **You can correct it.** Users confirm or correct what the AI saw before they get an answer.
* **Tested against ground truth.** I measured the AI against 24 synthetic portraits with known answers before it talked to real users.

## How I built it

* Designed every flow myself and built it with Lovable, Claude and Cursor
* React and TanStack Start on Supabase, with the OpenAI and Anthropic APIs behind server side functions
* Session recordings in Microsoft Clarity to see where people got stuck

## What users taught me

368 testers joined in about a month. When onboarding lost people, I watched the sessions, rebuilt the flow and lifted completion by about 25%. I also switched off outfit suggestions after weeks of work, because tests showed mismatched results.

## About me

I'm Ana Soares, a product manager in Hamburg. Portfolio: https://anasoares.lovable.app
