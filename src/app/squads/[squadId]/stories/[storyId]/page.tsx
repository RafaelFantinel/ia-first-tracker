import { StoryPage } from "@/components/story-page";

export default async function Page({ params }: { params: Promise<{ storyId: string }> }) {
  return <StoryPage storyId={(await params).storyId} />;
}
