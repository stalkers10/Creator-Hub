# CreatorHub delivery plan

Phase 2B implementation is on `fix/phase-2a-frontend`. Use the [product specification](specification/Content_Creator_Platform_SPDOC_v2.md) for behavior and the supplied mockups for layout.

## Phase 2B — Implemented journeys

| Journey | Delivered | Verification |
| --- | --- | --- |
| Home and Discover | Live feed, creator discovery, search, filters and quota states | Phone-width web preview against the local API, including creator navigation and returning to the search |
| Creator and post detail | Profile metrics, tier selection, public and premium filters, older posts, locked previews and gated comments | Browser checkout entry and paid content, plus API entitlement, social and reporting tests |
| Memberships and checkout | XAF mobile-money checkout, confirmed-payment destination, management, cancellation, renewal and billing history | Browser membership and billing navigation, cancellation through the paid period, payment lifecycle through integration tests |
| Account and onboarding | Welcome, role selection, registration, optional email verification, profile, settings, notification targets and mark-all-read | Browser registration entry, cold-start password-reset route, settings, sign-out and guest access. API tests cover recovery and notification ownership |
| Creator studio | Creator landing dashboard, post management, membership tiers and profile editor | Creator published a post and created a tier from the phone-width browser. API integration tests cover publishing and permissions |
| Administration | Overview, people, applications, report queue, payment records and administrative activity | Browser report resolution, account list and activity view. API tests check authorization, moderation and persistence of the decision |

Verification used an isolated PostgreSQL database for multi-role checks. New notifications store navigation targets when available. Historical notifications and administrative decisions made before these migrations have no reconstructed targets or audit history.

Apple sign-in, ephemeral stories, scheduled publishing and automated payouts remain product backlog items. Device and provider verification follows below.

## Integration and release

- [ ] **7. Phase 2C — Media and devices.** Exercise image and video selection, upload, playback, backgrounding and interrupted requests on Android and iOS. Check small screens, larger text, keyboard overlap, screen reader labels and slow connections. Record device and OS for each pass.
- [ ] **8. Phase 2D — External services.** Arrange sandbox credentials and a test mailbox while Phase 2B proceeds. Verify Cloudinary delivery, Brevo verification and recovery, and CamPay approval, failure and callback handling. Confirm a repeated payment notification produces one payment and one entitlement.
- [ ] **9. Staging and release.** Run Jenkins against the intended Kubernetes cluster. Test migrations with a clean database and an upgraded copy, then rehearse backup restoration and rollback. Run the complete automated suite and repeat the subscriber, creator and administrator journeys against staging. Record unresolved defects and release only after the critical journeys pass.
