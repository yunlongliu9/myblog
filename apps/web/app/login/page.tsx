import AccountForm from "@/components/AccountForm";

export default async function Page({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  return <AccountForm next={typeof next === "string" ? next : ""} action="login" />;
}
