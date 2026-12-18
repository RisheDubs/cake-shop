import { CenteredMessage } from "@/components/ui/bits";

export default function NotFound() {
  return (
    <CenteredMessage title="This page has crumbled" action={{ href: "/", label: "Back to the cakes" }}>
      We couldn&rsquo;t find what you were looking for.
    </CenteredMessage>
  );
}
