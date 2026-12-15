import { adminJsonRoute, text } from "@/lib/admin/json-route";
import { revokeApiKey } from "@/lib/admin/services/api-keys";

export const POST = adminJsonRoute((body, user) => revokeApiKey(user, text(body, "apiKeyId")));
