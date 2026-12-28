import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { CartItem, MenuItemDto } from '../types';

export interface DeliverySchedule {
  mode: 'ASAP' | 'SCHEDULED';
  day: 'TODAY' | 'TOMORROW';
  slot: string;
}

export interface LastAddedSummary {
  item: MenuItemDto;
  quantity: number;
  spiceLevel: string;
  portion: string;
  portionDelta: number;
  specialInstructions: string;
  addedTotal: number;
}

interface CartContextValue {
  items: CartItem[];
  delivery: DeliverySchedule;
  orderNotes: string;
  itemCount: number;
  subtotal: number;
  lastAdded: LastAddedSummary | null;
  diningFilterSearch: string;
  addItem: (
    menuItem: MenuItemDto,
    options?: {
      quantity?: number;
      spiceLevel?: string;
      portion?: string;
      portionDelta?: number;
      specialInstructions?: string;
    },
  ) => LastAddedSummary;
  updateQuantity: (key: string, delta: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  setDelivery: (d: DeliverySchedule) => void;
  setOrderNotes: (notes: string) => void;
  setDiningFilterSearch: (search: string) => void;
}

const CART_STORAGE_KEY = 'stayx_cart_v1';

function loadSavedCart(): CartItem[] {
  try {
    const raw = sessionStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadSavedCart);
  const [delivery, setDelivery] = useState<DeliverySchedule>({
    mode: 'ASAP',
    day: 'TODAY',
    slot: '08:30 AM',
  });
  const [orderNotes, setOrderNotes] = useState('');
  const [lastAdded, setLastAdded] = useState<LastAddedSummary | null>(null);
  const [diningFilterSearch, setDiningFilterSearch] = useState('');

  useEffect(() => {
    try {
      sessionStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  const addItem = useCallback(
    (
      menuItem: MenuItemDto,
      options?: {
        quantity?: number;
        spiceLevel?: string;
        portion?: string;
        portionDelta?: number;
        specialInstructions?: string;
      },
    ): LastAddedSummary => {
      const spiceLevel =
        options?.spiceLevel ||
        menuItem.spiceLevels?.[1] ||
        menuItem.spiceLevels?.[0] ||
        'Medium';
      const portion = options?.portion || menuItem.portions?.[0]?.label || 'Regular';
      const portionDelta =
        options?.portionDelta ??
        menuItem.portions?.find((p) => p.label === portion)?.delta ??
        0;
      const specialInstructions = options?.specialInstructions?.trim() || '';
      const quantity = options?.quantity ?? 1;
      const key = `${menuItem.id}__${spiceLevel}__${portion}__${specialInstructions}`;

      setItems((prev) => {
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) =>
            i.key === key
              ? { ...i, quantity: Math.min(25, i.quantity + quantity) }
              : i,
          );
        }
        return [
          ...prev,
          {
            key,
            menuItem,
            quantity,
            spiceLevel,
            portion,
            portionDelta,
            specialInstructions,
          },
        ];
      });

      const summary: LastAddedSummary = {
        item: menuItem,
        quantity,
        spiceLevel,
        portion,
        portionDelta,
        specialInstructions,
        addedTotal: (menuItem.price + portionDelta) * quantity,
      };
      setLastAdded(summary);
      return summary;
    },
    [],
  );

  const updateQuantity = useCallback((key: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setOrderNotes('');
    setLastAdded(null);
    try {
      sessionStorage.removeItem(CART_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const itemCount = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items],
  );

  const subtotal = useMemo(
    () =>
      items.reduce(
        (sum, i) => sum + (i.menuItem.price + i.portionDelta) * i.quantity,
        0,
      ),
    [items],
  );

  return (
    <CartContext.Provider
      value={{
        items,
        delivery,
        orderNotes,
        itemCount,
        subtotal,
        lastAdded,
        diningFilterSearch,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        setDelivery,
        setOrderNotes,
        setDiningFilterSearch,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
