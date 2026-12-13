import { getIdentity } from "@/core/website/identity";
import { Icon } from "./Icon";

/** The site's mark (the owner's pick, else client.json's) as an icon. */
export async function BrandMark(props: { size?: number; strokeWidth?: number; className?: string }) {
  const { mark } = await getIdentity();
  return <Icon name={mark} {...props} />;
}
