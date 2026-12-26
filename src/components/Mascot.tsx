import Image from "next/image";

const artwork = {
  dinosaur: {src:"/assets/mascots/dino-welcome.webp", width:255, height:344},
  owl: {src:"/assets/mascots/owl-teaching.webp", width:255, height:285},
  treehouse: {src:"/assets/backgrounds/treehouse.webp", width:640, height:322},
} as const;

type Props = { variant: keyof typeof artwork; className?: string; priority?: boolean; sizes?: string; };

export default function Mascot({variant, className, priority = false, sizes}: Props) {
  const art = artwork[variant];
  return <Image {...art} alt="" className={className} priority={priority} sizes={sizes} unoptimized />;
}
