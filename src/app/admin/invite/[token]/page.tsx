import { view, type ViewProps } from "@/views";

export { generateMetadata } from "@/views/pages/admin/invite";

// A route only. What it shows is the "admin.invite" view, which a client may replace in theme/views.ts.
const View = view("admin.invite");

export default function Route(props: ViewProps<"admin.invite">) {
  return <View {...props} />;
}
