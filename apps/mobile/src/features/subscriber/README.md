# Subscriber experience data contracts

`EXPO_PUBLIC_SUBSCRIBER_DEMO_MODE=true` selects the fixture data in `demo-data.ts`. Demo mode uses those fixtures for subscriber reads and local social actions; it does not call the subscriber API for those actions. Set it to `false` to use API adapters. Production mode never falls back to fixtures after an API error.

## Existing API routes and current state

The Express app mounts routes at the root, without `/api/v1`.

| Route | Current implementation | Expected mobile response |
| --- | --- | --- |
| `GET /users/me` | Implemented | `{ user: PublicUser }` |
| `GET /feed` | 501 stub | `{ posts: SubscriberPost[], nextCursor, stories? }`; Following filter is not specified |
| `GET /creators` | 501 stub | `{ creators: CreatorSummary[] }`; search/category parameters are not specified |
| `GET /creators/:id` | 501 stub | `{ creator, plans, posts }` |
| `GET /posts/:id` | 501 stub | `{ post, comments }` |
| `GET /plans` | 501 stub | `CreatorPlan[]` |
| `GET /subscriptions/me` | 501 stub | `{ subscriptions: Membership[] }` |
| `GET /notifications` | 501 stub | `{ notifications: SubscriberNotification[] }` |
| `PATCH /notifications/:id/read` | 501 stub | 204 or a typed updated notification |
| `POST /creators/:id/follow` | 501 stub | Follow state/confirmation contract is not specified |
| `POST /posts/:id/like` | 501 stub | Like state/confirmation contract is not specified |
| `POST /posts/:id/save` | 501 stub | Save state/confirmation contract is not specified |
| `POST /posts/:id/comments` | 501 stub | Created comment response is not specified |
| `PUT /users/me` | 501 stub | Profile update response is not specified |

## Missing capabilities and security requirements

- There is no stories endpoint. Stories use demo fixtures only.
- There is no saved-post listing endpoint. Saved content uses demo fixtures only.
- Checkout routes (`POST /subscriptions` and `POST /payments`) exist but are 501 stubs, and no payment confirmation response is available. Checkout intentionally creates no subscription or payment and never shows success.
- The current post and feed routes are 501 stubs. There is no server-side premium entitlement response or premium media authorization implemented. Before these routes return posts, the API must verify the subscriber's active membership and omit protected media for viewers without access. The mock premium post includes only a public preview image and no protected media URL; the mobile visibility check is not an authorization boundary.
- The creator profile schema has no cover image or category fields. Those fields are populated only in demo fixtures.
- Notification preferences and profile photo updates have no API contract.

The feature-specific types in `types.ts` describe the client contract expected once the corresponding API controllers are implemented. They are not proof that a currently stubbed route returns that shape.
