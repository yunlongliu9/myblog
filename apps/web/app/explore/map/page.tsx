import TravelMap from "@/components/travel/TravelMap";
import Guides from "@/components/travel/Guides";
import { currentUser } from "@/lib/session";
import { destinations } from "@/lib/destinations";

export const metadata = { title: "Travel Map · Yunlong Liu" };

export default async function Page({ searchParams }: PageProps<"/explore/map">) {
  const owner = await currentUser() === "owner";
  const places = destinations();
  const { country } = await searchParams;
  const initialCountry = places.find(place => place.country === country)?.country ?? null;
  return <TravelMap key={initialCountry} owner={owner} places={places} initialCountry={initialCountry}>
    <Guides owner={owner} />
  </TravelMap>;
}
