# LastMile AI

**Community-powered last-mile mobility intelligence for Pune Metro commuters.**

> **Status: idea stage.** This repository currently contains the concept, design and planning documents only. The working prototype will be built during the **GDG Pune "Build with Gemini: Pune Metro Edition"** hackathon on 5 December 2026, and the code will be added here then.

Challenge theme: **Urban Mobility**

## Problem
A commuter's journey doesn't end at the Metro exit. Whether a feeder bus is running, how long the shared-auto queue is, and what the fare should be is scattered across WhatsApp groups and guesswork. Commuters make last-mile decisions without knowing the real ground situation.

## Who it's for
Daily Metro commuters, students and first-time riders in Pune.

## Solution
Commuters submit short reports about onward transport as **text, voice (Marathi/Hindi/English) or photo**. Other commuters **confirm or dispute** them. The app turns these reports into a **ranked comparison of onward options** based on report freshness, community validation and agreement between reporters. When there is no recent data, it says so instead of guessing.

## How Gemini is used
1. **Multimodal understanding:** voice notes and photos (queues, bus numbers, fare boards) in local languages.
2. **Structured extraction:** free-form reports become a fixed schema, and irrelevant or manipulative input is rejected.
3. **Plain-language summaries** of current options, built only from validated data.

Gemini extracts and summarises. **Ranking is deterministic and transparent**, so the model never invents facts.

## Planned architecture
```mermaid
flowchart LR
  A[React web app] -->|text / voice / photo| B[Cloud Run API]
  B -->|extract structured report| C[Gemini API]
  B <--> D[(Firestore)]
  B -->|ranked options + summary| A
```

## Planned report schema
```json
{
  "isRelevant": true,
  "mode": "feeder_bus | shared_auto | rickshaw | cab | walk",
  "destination": "string | null",
  "waitMin": "number | null",
  "fareINR": "number | null",
  "status": "available | scarce | disrupted",
  "summaryEn": "string",
  "language": "string",
  "confidence": "number (0-1)"
}
```
Rule: extract only what was stated, and use `null` for anything unknown.

## Planned ranking logic
- Freshness weight = `0.5 ^ (ageMinutes / 30)`
- Vote factor = `(1 + confirms) / (1 + confirms + 2 * disputes)`
- Reports older than 3 hours are ignored.
- Labels: **High confidence** (3+ fresh reports from 2+ devices), **Low confidence**, **No recent data**.

## Privacy and safety by design
- No accounts and no stored location. Reports carry a random device ID only.
- Rate limiting and duplicate detection against spam.
- Report text is treated as data, never as instructions to the model.

## Planned stack
Google Gemini API, React, Firebase Firestore, Google Cloud Run.

## Roadmap
- [ ] Hackathon MVP (5 Dec 2026): text and voice reports, ranked options, confirm/dispute, Cloud Run deployment
- [ ] Photo reports
- [ ] Station-level rollout and moderation tools

## Author
Mahesh Lute: [GitHub](https://github.com/mahesh-lute-9) · [LinkedIn](https://www.linkedin.com/in/mahesh-lute)

Built for GDG Pune's *Build with Gemini: Pune Metro Edition*.