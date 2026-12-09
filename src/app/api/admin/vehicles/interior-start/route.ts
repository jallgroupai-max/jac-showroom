import { adminJsonRoute, text } from "@/lib/admin/json-route";
import { saveVehicleInteriorStart } from "@/lib/admin/services/vehicles";

export const POST = adminJsonRoute((body, user) =>
  saveVehicleInteriorStart(user, text(body, "vehicleId"), body),
);
