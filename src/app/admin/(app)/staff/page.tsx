import { view, type ViewProps } from "@/views";

export { generateMetadata } from "@/views/pages/admin/staff";

// A route only. What it shows is the "admin.staff" view, which a client may replace in theme/views.ts.
const View = view("admin.staff");

export default function Route(props: ViewProps<"admin.staff">) {
  return <View {...props} />;
}
