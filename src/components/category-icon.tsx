import {
  Baby, Banknote, BookOpen, Briefcase, Car, Circle, Coffee, Dog, Droplet, Ellipsis, Fuel, Gamepad, Gift,
  GraduationCap, HandHeart, Heart, House, Music, PiggyBank, Plane, Receipt, Shirt, ShoppingBag, Smartphone,
  Store, Utensils, Wifi, Wrench, Zap, type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils, car: Car, house: House, "shopping-bag": ShoppingBag, smartphone: Smartphone,
  heart: Heart, "book-open": BookOpen, ellipsis: Ellipsis, banknote: Banknote, briefcase: Briefcase,
  store: Store, gift: Gift, coffee: Coffee, shirt: Shirt, fuel: Fuel, plane: Plane, baby: Baby, dog: Dog,
  gamepad: Gamepad, music: Music, wifi: Wifi, zap: Zap, droplet: Droplet, wrench: Wrench,
  "graduation-cap": GraduationCap, "hand-heart": HandHeart, "piggy-bank": PiggyBank, receipt: Receipt,
  circle: Circle,
};

export function CategoryIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Circle;
  return <Icon size={size} strokeWidth={2} aria-hidden />;
}

/** A category's name in the current language. */
export function categoryName(locale: string, c: { nameEn: string; nameKm: string }): string {
  return locale === "km" ? c.nameKm : c.nameEn;
}
