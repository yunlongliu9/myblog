import TravelMap from "@/components/travel/TravelMap";
import { currentUser } from "@/lib/session";
import { destinations } from "@/lib/destinations";

export const metadata = { title: "Travel Map · Yunlong Liu" };

export default async function Page() {
  const user = await currentUser();
  return <TravelMap owner={user === "owner"} places={destinations()} />;
}
