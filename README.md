# Bharat AI CRM

Voice-first business assistant for Indian small businesses. The working prototype targets kirana credit sales, conversational corrections, outstanding balances and approved payment reminder emails.

## Hackathon submission
- [Live prototype](https://whisperflow.hatchable.site)
- [Video demonstration](https://youtu.be/uBptNz9J8aA)
- Current implementation: [`hatchable/`](hatchable/), including frontend, API handlers, PostgreSQL migrations and integration manifest.

## Run without secrets
The original local prototype remains at the repository root. Run `npm install` and `npm run dev` (see package.json). This is the earlier local prototype, not the full Sarvam-powered Kirana implementation. The current source uses the managed Hatchable runtime and is not a standalone Node server. For full functionality, deploy the `hatchable/` project with its migrations in Hatchable and configure a Sarvam API connection (or Gemini provider), and an eligible consented demo reminder email matching the customer record. No live database dump or API keys are included in the export. Email delivery is disabled unless configured. Wispr Flow is optional desktop dictation into the input field, not a direct API integration.

## Demo flow
1. Select Kirana. Speak or dictate a credit sale for Rahul Sharma.
2. Correct the order conversationally, then approve it to save the invoice.
3. Ask for the outstanding balance.
4. Request a polite Hindi payment reminder email and approve the preview.

## Architecture and limitations
Browser microphone -> Sarvam speech recognition -> contextual AI intent -> verified catalogue/customer and PostgreSQL records -> human approval -> invoice or Hatchable email. Gemini is a configurable alternative for text reasoning. This is a prototype with public demo endpoints, not a production multi-tenant service. Email is restricted to a configured test inbox and rate-limited. Provider acceptance is not proof of inbox delivery. Other business templates are not implemented. The export replaces fictional seed email domains with example.com; no live data was exported.
