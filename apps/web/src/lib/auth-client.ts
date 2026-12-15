"use client";

import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

/**
 * Browser auth client. baseURL defaults to the current origin, so the same build works on
 * localhost and on the deployed domain.
 */
export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
});
