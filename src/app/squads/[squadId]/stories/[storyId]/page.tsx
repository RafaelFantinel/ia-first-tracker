import Link from "next/link";
import { StoryView } from "@/components/story-view";

export default async function Page({ params }: { params: Promise<{ squadId: string; storyId: string }> }) {
  const { squadId, storyId } = await params;
  return (
    <>
      <Link href={`/squads/${squadId}`} className="mx-auto mb-1 block max-w-5xl text-muted underline underline-offset-2">
        Quadro
      </Link>
      <StoryView storyId={storyId} />
    </>
  );
}
