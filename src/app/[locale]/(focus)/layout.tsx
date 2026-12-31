import { getContext } from "@/server/context";

/** Full-screen tasks (Add, Edit) without the bottom bar, like the design. */
export default async function FocusLayout({ children }: LayoutProps<"/[locale]">) {
  await getContext();
  return <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-3 pb-4">{children}</main>;
}
