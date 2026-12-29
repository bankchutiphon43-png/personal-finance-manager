"use client";

import {
  Banknote,
  Briefcase,
  Car,
  Clock,
  Coffee,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  PiggyBank,
  Plane,
  PlusCircle,
  Shield,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  Utensils,
  Wallet,
  Wifi,
  Zap,
  type LucideProps,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<LucideProps>> = {
  wallet: Wallet,
  banknote: Banknote,
  landmark: Landmark,
  smartphone: Smartphone,
  "piggy-bank": PiggyBank,
  utensils: Utensils,
  car: Car,
  home: Home,
  zap: Zap,
  wifi: Wifi,
  "shopping-bag": ShoppingBag,
  "heart-pulse": HeartPulse,
  film: Film,
  "credit-card": CreditCard,
  briefcase: Briefcase,
  clock: Clock,
  gift: Gift,
  sparkles: Sparkles,
  coffee: Coffee,
  "graduation-cap": GraduationCap,
  plane: Plane,
  shield: Shield,
  tag: Tag,
  "plus-circle": PlusCircle,
  "more-horizontal": MoreHorizontal,
};

export function IconGlyph({
  name,
  className = "w-5 h-5",
}: {
  name?: string | null;
  className?: string;
}) {
  const Icon = (name && ICON_MAP[name]) || Tag;
  return <Icon className={className} />;
}
