import { BottomNav, SideNav } from "@/components/nav";
import { getContext } from "@/server/context";

export default async function AppLayout({ children }: LayoutProps<"/[locale]">) {
  await getContext();
  return (
    <div className="lg:flex">
      <SideNav />
      <main className="mx-auto w-full max-w-3xl px-4 pt-4 pb-28 lg:px-8 lg:pt-8 lg:pb-12">{children}</main>
      <BottomNav />
    </div>
  );
}
