import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ManualReader } from "@/components/manual-reader"
import { findManual } from "@/lib/server/manual-files"

export const dynamic = "force-dynamic"

type Props = { params: Promise<{ id: string; size: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id, size } = await params
  const choice = await findManual(id, size)
  return { title: choice ? `${choice.manual.title} – Assembly Manual` : "PAX" }
}

/**
 * One manual in a tab of its own, so the app stays usable beside it. It does
 * not load the app's data or talk to the carousel.
 */
export default async function ManualPage({ params }: Props) {
  const { id, size } = await params
  if (!(await findManual(id, size))) notFound()
  return <ManualReader id={id} sizeId={size} />
}
