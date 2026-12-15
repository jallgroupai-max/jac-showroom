import { adminJsonRoute } from "@/lib/admin/json-route";
import { createApiKey } from "@/lib/admin/services/api-keys";

export const POST = adminJsonRoute((body, user) => createApiKey(user, body));
