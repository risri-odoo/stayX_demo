# POS Integration Guide

StayX keeps restaurant POS integration strictly decoupled from HAIP/PMS via the `PosAdapter` interface (`apps/api/src/integrations/pos/PosAdapter.ts`).

## Why Independent?
Do not assume a hotel PMS exposes a complete restaurant kitchen/POS ordering API simply because it manages products and folios.

## Adding a Concrete POS Provider
1. Implement `PosAdapter` (`submitOrder`, `getOrderStatus`).
2. Store the external order ID on `tickets.pos_order_id`.
3. Exclude demo records (`isDemo: true`) from live submissions.
4. Wire the provider inside `createPosAdapter()` based on `POS_PROVIDER` and `POS_ENABLED`.
5. Log every outbound attempt to `integration_logs`.
