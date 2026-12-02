'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { 
  ShoppingBag, Package, Users, Megaphone, UserCheck, 
  Lock, ArrowLeft, CheckCircle, CheckCircle2, 
  TrendingUp, Plus, Trash2, Pencil, 
  X, Search, MessageCircle, ExternalLink,
  Image as ImageIcon, Video, Sliders, Zap, Settings
} from 'lucide-react';
import { siteConfig } from '@/config/site';
import { products as initialProducts, Product, ProductColor } from '@/data/products';
import { defaultHeroSlides } from '@/components/HeroCarousel';
import { defaultOffers } from '@/components/OffersCarousel';
import { defaultPolicies, StorePolicies } from '@/components/TrustAndPolicies';
import { mergeCategories } from '@/hooks/useCategories';
import ProductPreviewModal from '@/components/ProductPreviewModal';
import SofiaAdminWidget from '@/components/SofiaAdminWidget';
import { uploadMedia, deleteStorageUrls, collectProductMediaUrls } from '@/lib/mediaClient';

type UserRole = 'Super Admin' | 'Logística y Pagos' | 'Marketing y Afiliados';

interface OrderItem {
  id: string;
  title: string;
  price: number;
  quantity: number;
  image: string;
  selectedColor?: string;
  selectedSize?: string;
}

interface Order {
  id: string;
  date: string;
  status: 'Pendiente de verificación' | 'Pago Aprobado' | 'En Preparación' | 'Despachado' | 'Entregado' | 'Cancelado';
  customer: {
    nombre: string;
    apellido: string;
    cedula: string;
    telefono: string;
  };
  shipping: {
    courier: string;
    estado: string;
    ciudad: string;
    direccion: string;
    isFreeShipping: boolean;
    trackingNumber?: string;
  };
  payment: {
    method: string;
    reference: string;
    hasReceipt: boolean;
    receiptImage?: string;
  };
  items: OrderItem[];
  financials: {
    total: number;
    cost: number;
    commission?: number;
    utility: number;
    tasaBcv?: number;
    totalBs?: number;
  };
  attribution: {
    affiliateCode: string;
    channel: string;
  };
}

interface AffiliateUser {
  nombre: string;
  email: string;
  codigo: string;
  joinedAt: string;
}

function safeLocalStorageSet(key: string, value: any) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }
}

interface WhatsAppEntry {
  id: string;
  numero: string;
  etiqueta: string;
  relevancia: string;
  activo: boolean;
  es_principal_admin: boolean;
}

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [currentRole, setCurrentRole] = useState<UserRole>('Super Admin');
  const [activeTab, setActiveTab] = useState<'pedidos' | 'inventario' | 'afiliados' | 'publicidad' | 'crm' | 'finanzas' | 'ajustes'>('pedidos');
  const [notification, setNotification] = useState('');

  // Fetch con sesión de servidor (cookie httpOnly). Si responde 401 la sesión expiró: vuelve al login.
  const adminFetch = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, { ...init, credentials: 'same-origin' });
    if (res.status === 401) {
      setIsAuthenticated(false);
      setNotification('Tu sesión expiró. Vuelve a iniciar sesión.');
      setTimeout(() => setNotification(''), 6000);
    }
    return res;
  };
  const [visitStats, setVisitStats] = useState<{ totalReal: number; todayReal: number; activeNowReal: number } | null>(null);
  const [visitsLoading, setVisitsLoading] = useState(false);

  const loadVisitStats = async () => {
    setVisitsLoading(true);
    try {
      const res = await fetch(`/api/visits?t=${Date.now()}`, { cache: 'no-store' });
      const j = await res.json();
      setVisitStats({ totalReal: j.totalReal || 0, todayReal: j.todayReal || 0, activeNowReal: j.activeNowReal || 0 });
    } catch (e) {
      console.error('Error cargando visitas:', e);
    } finally {
      setVisitsLoading(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) loadVisitStats();
  }, [isAuthenticated]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [montoVerificado, setMontoVerificado] = useState(false);
  // El checkbox de verificación se reinicia al abrir, cambiar o cerrar un pedido
  useEffect(() => {
    setMontoVerificado(false);
  }, [selectedOrder?.id]);
  const [orderFilter, setOrderFilter] = useState('Todos');
  const [trackingInput, setTrackingInput] = useState('');

  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({
    title: '',
    price: '',
    originalPrice: '',
    divisaPrice: '',
    cost: '',
    stock: '',
    category: 'Hogar',
    affiliateCommission: '10',
    description: '',
    features: '',
    benefits: '',
    badge: '',
    adCopy: '',
    driveUrl: '',
    isBestSeller: false,
    images: ['', '', '', ''],
    colors: [] as ProductColor[],
    sizes: '',
    demoVideo: '',
  });
  const [colorGalleryFor, setColorGalleryFor] = useState<string | null>(null);
  // Archivos subidos en esta sesión de edición (para limpiar los que no lleguen a guardarse)
  const sessionUploads = useRef<Set<string>>(new Set());
  const [customColorName, setCustomColorName] = useState('');
  const [customColorHex, setCustomColorHex] = useState('#2563EB');
  const QUICK_COLORS: ProductColor[] = [
    { name: 'Blanco', hex: '#FFFFFF' },
    { name: 'Negro', hex: '#111827' },
    { name: 'Gris / Plata', hex: '#9CA3AF' },
    { name: 'Azul', hex: '#2563EB' },
    { name: 'Rojo', hex: '#DC2626' },
    { name: 'Verde', hex: '#16A34A' },
    { name: 'Morado', hex: '#7C3AED' },
    { name: 'Rosado', hex: '#EC4899' },
    { name: 'Amarillo', hex: '#EAB308' },
    { name: 'Dorado', hex: '#D97706' },
  ];
  const addProductColor = (c: ProductColor) => {
    const name = c.name.trim();
    if (!name) return;
    setProductForm(prev =>
      prev.colors.some(x => x.name.toLowerCase() === name.toLowerCase())
        ? prev
        : { ...prev, colors: [...prev.colors, { name, hex: c.hex }] }
    );
  };

  const [categories, setCategories] = useState<string[]>(() => mergeCategories(null, []));
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editingCat, setEditingCat] = useState<{ old: string; name: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [tasaBcv, setTasaBcv] = useState<number | null>(null);

  const [registeredAffiliates, setRegisteredAffiliates] = useState<AffiliateUser[]>([]);
  const [paidAffiliateMap, setPaidAffiliateMap] = useState<Record<string, number>>({});

  const [heroSlides, setHeroSlides] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const local = localStorage.getItem('store_hero_slides');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return defaultHeroSlides;
  });
  const [editingHeroId, setEditingHeroId] = useState<any>(null);
  const [heroForm, setHeroForm] = useState({ 
    title: '', 
    subtitle: '', 
    badge: '', 
    btnText: 'Comprar Ahora', 
    btnLink: '/catalogo', 
    desktopImg: '', 
    mobileImg: '',
    showBtn: true 
  });

  const [offers, setOffers] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const local = localStorage.getItem('store_offers');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return defaultOffers;
  });
  const [editingOfferId, setEditingOfferId] = useState<any>(null);
  const [offerForm, setOfferForm] = useState({ 
    tag: '', 
    title: '', 
    desc: '', 
    discount: '', 
    link: '/catalogo', 
    gradient: 'from-slate-900 via-slate-800 to-orange-950', 
    desktopImg: '', 
    mobileImg: '',
    btnText: 'Aprovechar Oferta',
    showBtn: true 
  });

  const [catBanners, setCatBanners] = useState<any[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const local = localStorage.getItem('store_cat_slides');
        if (local) {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return [];
  });
  const [editingCatBannerId, setEditingCatBannerId] = useState<any>(null);
  const [catBannerForm, setCatBannerForm] = useState({ 
    category: 'Todos', 
    link: '/catalogo', 
    desktopImg: '', 
    mobileImg: '',
    btnText: 'Ver Departamento',
    showBtn: true 
  });

  const [policiesForm, setPoliciesForm] = useState<StorePolicies>(defaultPolicies);

  const [adSpendInput, setAdSpendInput] = useState<number>(0);
  const [metaPixelId, setMetaPixelId] = useState(siteConfig.metaPixelId || '');
  const [searchTerm, setSearchTerm] = useState('');

  const [storeSettings, setStoreSettings] = useState({
    storeName: siteConfig.storeName,
    whatsappNumber: siteConfig.whatsappNumber,
    whatsappNumbers: [
      {
        id: 'wa-principal',
        numero: siteConfig.whatsappNumber.replace(/\D/g, ''),
        etiqueta: 'Oficina / Administración',
        relevancia: 'Atención humana directa, confirmación de pagos y soporte de pedidos',
        activo: true,
        es_principal_admin: true,
      },
    ] as WhatsAppEntry[],
    email: siteConfig.email,
    location: siteConfig.location,
    freeShippingThreshold: siteConfig.shipping.freeShippingThreshold,
    shippingCompanies: siteConfig.shipping.companies.join(', '),
    pagoMovilBanco: siteConfig.paymentMethods.pagoMovil.banco,
    pagoMovilTelefono: siteConfig.paymentMethods.pagoMovil.telefono,
    pagoMovilCedula: siteConfig.paymentMethods.pagoMovil.cedula,
    pago_movil_qr_url: '',
    transfBanco: siteConfig.paymentMethods.transferencia.banco,
    transfCuenta: siteConfig.paymentMethods.transferencia.cuenta,
    transfTitular: siteConfig.paymentMethods.transferencia.titular,
    transfRif: siteConfig.paymentMethods.transferencia.rif,
    zelleEmail: siteConfig.paymentMethods.zelle.email,
    zelleTitular: siteConfig.paymentMethods.zelle.titular,
    binancePayId: siteConfig.paymentMethods.binance.payId,
    binanceEmail: '',
    binanceUsdtAddress: siteConfig.paymentMethods.binance.usdtAddress,
  });

  // Abre el detalle y descarga el comprobante Base64 solo de este pedido.
  const openOrder = async (order: Order) => {
    setSelectedOrder(order);
    if (!order.payment?.hasReceipt || order.payment.receiptImage) return;
    try {
      const res = await adminFetch(`/api/store?key=store_orders&orderId=${encodeURIComponent(order.id)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      if (typeof json.data === 'string') {
        setSelectedOrder((prev) =>
          prev && prev.id === order.id
            ? { ...prev, payment: { ...prev.payment, receiptImage: json.data } }
            : prev
        );
      }
    } catch (e) {}
  };

  const syncStoreKey = async (key: string, value: any) => {
    safeLocalStorageSet(key, value);
    try {
      await adminFetch('/api/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value }),
      });
    } catch (e) {
      console.error(`Error sincronizando ${key} en la nube:`, e);
    }
  };

  const syncProducts = async (updatedProducts: Product[]) => {
    setProducts(updatedProducts);
    safeLocalStorageSet('store_products', updatedProducts);
    try {
      const res = await adminFetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedProducts),
      });
      return res.ok;
    } catch (err) {
      console.error('Error sincronizando productos:', err);
      return false;
    }
  };

  const isVideoSource = (url: string) => {
    if (!url) return false;
    return url.endsWith('.mp4') || url.includes('.mp4?') || url.startsWith('data:video');
  };

  const insertImageInDescription = (url: string) => {
    const snippet = `\n![imagen](${url})\n`;
    const ta = document.getElementById('product-description') as HTMLTextAreaElement | null;
    const at = ta ? ta.selectionStart : null;
    setProductForm((prev) => {
      const text = prev.description || '';
      const pos = at === null || at > text.length ? text.length : at;
      return { ...prev, description: text.slice(0, pos) + snippet + text.slice(pos) };
    });
  };

  // track=true: archivo de producto (se limpia de Storage si nunca se guarda o se reemplaza)
  const handleMediaUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    callback: (url: string) => void,
    track = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    notify('Optimizando y subiendo a Supabase Storage...');
    try {
      const url = await uploadMedia(file);
      if (track) sessionUploads.current.add(url);
      callback(url);
      notify('¡Archivo subido con éxito!');
    } catch (err: any) {
      console.error('Error subiendo archivo:', err);
      alert('Error al subir archivo: ' + (err?.message || err));
    }
  };

  // Borra de Storage lo que ya no esté referenciado por ningún producto (propio bucket, no compartido)
  const cleanupOrphans = async (before: Product[], after: Product[]) => {
    const stillUsed = collectProductMediaUrls(after);
    const candidates = new Set<string>([...collectProductMediaUrls(before), ...sessionUploads.current]);
    const orphans = Array.from(candidates).filter(u => !stillUsed.has(u));
    sessionUploads.current = new Set();
    await deleteStorageUrls(orphans);
  };

  // Carga la lista de categorías de Supabase y migra las que ya existen en los productos
  const initCategories = async (prods: Product[]) => {
    const productCats = Array.from(new Set(prods.map(p => p.category).filter(Boolean)));
    let stored: string[] | null = null;
    try {
      const res = await fetch(`/api/store?key=store_categories&t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.data)) stored = j.data;
      }
    } catch (_) {}
    const merged = mergeCategories(stored, productCats);
    setCategories(merged);
    if (!stored || merged.length !== stored.length) {
      await syncStoreKey('store_categories', merged);
    }
  };

  useEffect(() => {
    fetch(`/api/products?t=${Date.now()}`, { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        const hasData = Array.isArray(data) && data.length > 0;
        if (hasData) {
          setProducts(data);
          safeLocalStorageSet('store_products', data);
        }
        initCategories(hasData ? data : initialProducts);
      })
      .catch(e => console.error('Error cargando inventario:', e));

    const loadMarketingData = async () => {
      try {
        const resHero = await fetch(`/api/store?key=store_hero_slides&t=${Date.now()}`, { cache: 'no-store' });
        if (resHero.ok) {
          const jHero = await resHero.json();
          if (Array.isArray(jHero.data) && jHero.data.length > 0) {
            setHeroSlides(jHero.data);
            safeLocalStorageSet('store_hero_slides', jHero.data);
          } else if (!jHero.data || jHero.data.length === 0) {
            const local = localStorage.getItem('store_hero_slides');
            if (local) {
              const parsed = JSON.parse(local);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setHeroSlides(parsed);
                await syncStoreKey('store_hero_slides', parsed);
              }
            }
          }
        }
      } catch (e) {}

      try {
        const resOff = await fetch(`/api/store?key=store_offers&t=${Date.now()}`, { cache: 'no-store' });
        if (resOff.ok) {
          const jOff = await resOff.json();
          if (Array.isArray(jOff.data) && jOff.data.length > 0) {
            setOffers(jOff.data);
            safeLocalStorageSet('store_offers', jOff.data);
          } else if (!jOff.data || jOff.data.length === 0) {
            const local = localStorage.getItem('store_offers');
            if (local) {
              const parsed = JSON.parse(local);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setOffers(parsed);
                await syncStoreKey('store_offers', parsed);
              }
            }
          }
        }
      } catch (e) {}

      try {
        const resCat = await fetch(`/api/store?key=store_cat_slides&t=${Date.now()}`, { cache: 'no-store' });
        if (resCat.ok) {
          const jCat = await resCat.json();
          if (Array.isArray(jCat.data) && jCat.data.length > 0) {
            setCatBanners(jCat.data);
            safeLocalStorageSet('store_cat_slides', jCat.data);
          } else if (!jCat.data || jCat.data.length === 0) {
            const local = localStorage.getItem('store_cat_slides');
            if (local) {
              const parsed = JSON.parse(local);
              if (Array.isArray(parsed) && parsed.length > 0) {
                setCatBanners(parsed);
                await syncStoreKey('store_cat_slides', parsed);
              }
            }
          }
        }
      } catch (e) {}

      try {
        const resCfg = await fetch(`/api/store?key=store_site_config&t=${Date.now()}`, { cache: 'no-store' });
        if (resCfg.ok) {
          const jCfg = await resCfg.json();
          if (jCfg.data) {
            setStoreSettings(prev => {
              const merged = { ...prev, ...jCfg.data };
              // Migración: si no hay lista guardada, se usa el número único anterior como principal
              if (!Array.isArray(jCfg.data.whatsappNumbers) || jCfg.data.whatsappNumbers.length === 0) {
                const legacy = String(jCfg.data.whatsappNumber || prev.whatsappNumber || '').replace(/\D/g, '');
                merged.whatsappNumbers = [{ ...prev.whatsappNumbers[0], numero: legacy }];
              }
              return merged;
            });
          }
        }
      } catch (e) {}

      try {
        const resPol = await fetch(`/api/store?key=store_policies&t=${Date.now()}`, { cache: 'no-store' });
        if (resPol.ok) {
          const jPol = await resPol.json();
          if (jPol.data) {
            setPoliciesForm({ ...defaultPolicies, ...jPol.data });
          }
        }
      } catch (e) {}
    };
    loadMarketingData();

  }, []);

  // Restaura la sesión desde la cookie de servidor (no desde localStorage).
  useEffect(() => {
    fetch('/api/admin/login', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => r.json())
      .then((j) => {
        if (j?.authenticated && j.role) {
          setCurrentRole(j.role as UserRole);
          if (j.role === 'Marketing y Afiliados') setActiveTab('afiliados');
          setIsAuthenticated(true);
        }
      })
      .catch(() => {});
  }, []);

  // Datos privados: solo se cargan con sesión admin válida (cookie httpOnly); un 401 devuelve al login.
  useEffect(() => {
    if (!isAuthenticated) return;
    const loadOrdersAndAffiliates = async () => {
      try {
        const res = await adminFetch(`/api/store?key=store_orders&t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.data)) {
            setOrders(json.data);
            safeLocalStorageSet('store_orders', json.data);
          }
        }
      } catch (e) {}

      try {
        const resAff = await adminFetch(`/api/store?key=store_affiliates&t=${Date.now()}`, { cache: 'no-store' });
        if (resAff.ok) {
          const jsonAff = await resAff.json();
          if (Array.isArray(jsonAff.data)) {
            setRegisteredAffiliates(jsonAff.data);
          }
        }
      } catch (e) {}

      try {
        const resPaid = await adminFetch(`/api/store?key=store_paid_affiliates&t=${Date.now()}`, { cache: 'no-store' });
        if (resPaid.ok) {
          const jsonPaid = await resPaid.json();
          if (jsonPaid.data) {
            if (Array.isArray(jsonPaid.data)) {
              const map: Record<string, number> = {};
              jsonPaid.data.forEach((c: string) => { map[c] = 999999; });
              setPaidAffiliateMap(map);
            } else if (typeof jsonPaid.data === 'object') {
              setPaidAffiliateMap(jsonPaid.data);
            }
          }
        }
      } catch (e) {}
    };

    const loadPrivateMarketing = async () => {
      try {
        const resMkt = await adminFetch(`/api/store?key=store_marketing_config&t=${Date.now()}`, { cache: 'no-store' });
        if (resMkt.ok) {
          const jMkt = await resMkt.json();
          if (jMkt.data) {
            if (jMkt.data.metaPixelId) setMetaPixelId(jMkt.data.metaPixelId);
            if (jMkt.data.adSpend !== undefined) setAdSpendInput(Number(jMkt.data.adSpend));
          }
        }
      } catch (e) {}
    };
    loadOrdersAndAffiliates();
    loadPrivateMarketing();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') loadOrdersAndAffiliates();
    }, 60000);
    return () => clearInterval(interval);

  }, [isAuthenticated]);

  const notify = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(''), 3500);
  };

  // La contraseña se valida SOLO en el servidor, que emite la cookie httpOnly de sesión.
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.role) {
        notify('Contraseña incorrecta. Revisa tus credenciales.');
        return;
      }
      setCurrentRole(json.role as UserRole);
      if (json.role === 'Logística y Pagos') setActiveTab('pedidos');
      if (json.role === 'Marketing y Afiliados') setActiveTab('afiliados');
      setPassword('');
      setIsAuthenticated(true);
    } catch {
      notify('No se pudo conectar con el servidor.');
    }
  };

  const handleLogout = () => {
    fetch('/api/admin/login', { method: 'DELETE', credentials: 'same-origin' }).catch(() => {});
    localStorage.removeItem('todomax_admin_auth');
    localStorage.removeItem('todomax_admin_role');
    setIsAuthenticated(false);
  };

  // Descuenta (-1) o devuelve (+1) piezas de un color; usa sizeStock[talla] si existe y mantiene stock = suma de tallas
  const ajustarStockColor = (c: ProductColor, itemsPedido: Order['items'], sign: 1 | -1): ProductColor => {
    const mine = itemsPedido.filter(it => it.selectedColor === c.name);
    if (mine.length === 0) return c;
    let next: ProductColor = { ...c };
    let sinTalla = 0;
    if (c.sizeStock) {
      const ss = { ...c.sizeStock };
      for (const it of mine) {
        const sz = it.selectedSize;
        if (sz && typeof ss[sz] === 'number') ss[sz] = Math.max(0, ss[sz] + sign * it.quantity);
        else sinTalla += it.quantity;
      }
      next.sizeStock = ss;
      const suma = Object.values(ss).reduce((a, b) => a + (Number(b) || 0), 0);
      next.stock = typeof c.stock === 'number' && sinTalla > 0 ? Math.max(0, suma + sign * sinTalla) : suma;
      return next;
    }
    const q = mine.reduce((s, it) => s + it.quantity, 0);
    return typeof c.stock === 'number' && q > 0 ? { ...c, stock: Math.max(0, c.stock + sign * q) } : c;
  };

  const actualizarEstadoPedido = async (orderId: string, nuevoEstado: Order['status'], tracking?: string) => {
    const ordenPrevia = orders.find(o => o.id === orderId);

    // Estados con stock ya descontado; el descuento/reversa ocurre solo al cruzar la frontera, nunca dos veces
    const ESTADOS_DESCONTADOS: Order['status'][] = ['Pago Aprobado', 'En Preparación', 'Despachado', 'Entregado'];
    const estabaDescontado = !!ordenPrevia && ESTADOS_DESCONTADOS.includes(ordenPrevia.status);
    const quedaDescontado = ESTADOS_DESCONTADOS.includes(nuevoEstado);

    if (ordenPrevia && !estabaDescontado && quedaDescontado) {
      const productosActualizados = products.map(p => {
        const itemsPedido = ordenPrevia.items.filter(it => String(it.id) === String(p.id));
        if (itemsPedido.length > 0) {
          const total = itemsPedido.reduce((s, it) => s + it.quantity, 0);
          return {
            ...p,
            stock: Math.max(0, p.stock - total),
            colors: p.colors?.map(c => ajustarStockColor(c, itemsPedido, -1)),
          };
        }
        return p;
      });
      await syncProducts(productosActualizados);
    }

    if (ordenPrevia && estabaDescontado && !quedaDescontado) {
      const productosActualizados = products.map(p => {
        const itemsPedido = ordenPrevia.items.filter(it => String(it.id) === String(p.id));
        if (itemsPedido.length > 0) {
          const total = itemsPedido.reduce((s, it) => s + it.quantity, 0);
          return {
            ...p,
            stock: p.stock + total,
            colors: p.colors?.map(c => ajustarStockColor(c, itemsPedido, 1)),
          };
        }
        return p;
      });
      await syncProducts(productosActualizados);
    }

    const ordenesActualizadas = orders.map(ord => {
      if (ord.id === orderId) {
        return {
          ...ord,
          status: nuevoEstado,
          shipping: {
            ...ord.shipping,
            trackingNumber: tracking || ord.shipping.trackingNumber,
          }
        };
      }
      return ord;
    });

    setOrders(ordenesActualizadas);
    await syncStoreKey('store_orders', ordenesActualizadas);

    if (selectedOrder && selectedOrder.id === orderId) {
      const updated = ordenesActualizadas.find(o => o.id === orderId);
      setSelectedOrder(
        updated
          ? { ...updated, payment: { ...updated.payment, receiptImage: updated.payment.receiptImage ?? selectedOrder.payment?.receiptImage } }
          : null
      );
    }
    notify(`Pedido ${orderId} actualizado a "${nuevoEstado}" en la nube`);
  };

  // Normaliza teléfono venezolano a formato internacional (solo dígitos) y arma la URL de WhatsApp según dispositivo
  const buildWhatsAppUrl = (phone: string, message: string) => {
    let cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '58' + cleanPhone.slice(1);
    else if (cleanPhone.length === 10 && cleanPhone.startsWith('4')) cleanPhone = '58' + cleanPhone;
    const cleanMessage = String(message || '').replace(/�/g, '');
    const encoded = encodeURIComponent(cleanMessage);
    return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encoded}`;
  };

  const esRetiroEnTienda = (order: Order) =>
    /retiro|tienda/i.test(`${order.shipping.courier || ''} ${order.shipping.direccion || ''}`);

  const descargarComprobante = async (url: string, orderId: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const ext = (blob.type.split('/')[1] || 'jpg').split('+')[0];
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `comprobante-${orderId}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(objUrl);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const enviarNotificacionCliente = (order: Order, tipo: 'aprobado' | 'despacho' | 'retiro') => {
    const telefono = order.customer.telefono;
    let mensaje = '';

    if (tipo === 'retiro') {
      mensaje = `¡Hola ${order.customer.nombre}! Tu pedido *${order.id}* ya está LISTO para retirar en nuestra tienda física. Dirección: Centro Comercial Doña Grazia, Av. Los Andes, Piso 1, Local 50, Barinas. Horario de atención: Lunes a viernes de 9:00 am a 5:00 pm | Sábados de 9:00 am a 12:00 pm. ¡Te esperamos en Importadora TodoMax!`;
    } else if (tipo === 'aprobado') {
      mensaje = `¡Hola ${order.customer.nombre}! 👋 Te confirmamos que tu pago para la orden *${order.id}* en *TodoMax* ha sido VALIDADO con éxito. ✅ Tu pedido ya entró en preparación para despacho.`;
    } else if (tipo === 'despacho') {
      mensaje = `¡Buenas noticias ${order.customer.nombre}! 🚚 Tu pedido *${order.id}* ha sido DESPACHADO por *${order.shipping.courier}*. Número de Guía: *${order.shipping.trackingNumber || 'En tránsito'}*. ¡Gracias por confiar en TodoMax!`;
    }

    window.open(buildWhatsAppUrl(telefono, mensaje), '_blank', 'noopener,noreferrer');
  };

  const saveCategories = async (list: string[]) => {
    setCategories(list);
    await syncStoreKey('store_categories', list);
  };

  const handleAddCategory = async () => {
    const name = newCatName.trim();
    if (!name) return;
    if (categories.some(c => c.toLowerCase() === name.toLowerCase())) {
      notify('Esa categoría ya existe');
      return;
    }
    await saveCategories([...categories, name]);
    setNewCatName('');
    notify(`Categoría "${name}" creada`);
  };

  const handleRenameCategory = async () => {
    if (!editingCat) return;
    const name = editingCat.name.trim();
    if (!name) return;
    if (name !== editingCat.old && categories.some(c => c.toLowerCase() === name.toLowerCase())) {
      notify('Ya existe una categoría con ese nombre');
      return;
    }
    if (name !== editingCat.old) {
      await saveCategories(categories.map(c => (c === editingCat.old ? name : c)));
      if (products.some(p => p.category === editingCat.old)) {
        await syncProducts(products.map(p => (p.category === editingCat.old ? { ...p, category: name } : p)));
      }
      if (productForm.category === editingCat.old) setProductForm({ ...productForm, category: name });
      notify('Categoría renombrada y productos actualizados');
    }
    setEditingCat(null);
  };

  const handleDeleteCategory = async (name: string) => {
    const count = products.filter(p => p.category === name).length;
    if (count > 0) {
      notify(`No se puede eliminar: tiene ${count} producto(s) asignado(s)`);
      return;
    }
    if (!confirm(`¿Eliminar la categoría "${name}"?`)) return;
    await saveCategories(categories.filter(c => c !== name));
    notify('Categoría eliminada');
  };

  const openPreview = async () => {
    if (!productForm.title || !productForm.price) {
      notify('Completa al menos título y precio para ver la vista previa');
      return;
    }
    setShowPreview(true);
    try {
      const r = await fetch('/api/tasa-bcv');
      const j = r.ok ? await r.json() : null;
      setTasaBcv(j?.tasa ? Number(j.tasa) : null);
    } catch (_) {
      setTasaBcv(null);
    }
  };

  const handleSaveProduct = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!productForm.title || !productForm.price) return;

    const benefitsArray = productForm.benefits.split('\n').map(b => b.trim()).filter(Boolean);
    const featuresArray = productForm.features.split('\n').map(f => f.trim()).filter(Boolean);
    const imagesArray = productForm.images.filter(img => img.trim() !== '');
    const sizesArray = Array.from(new Set(productForm.sizes.split(/[,\n]/).map(x => x.trim().slice(0, 30)).filter(Boolean)));
    const demoVideoUrl = productForm.demoVideo.trim();
    // Solo se conservan las tallas vigentes en la matriz de stock por color; el stock del color = suma de sus tallas
    const colorsToSave: ProductColor[] = productForm.colors.map(c => {
      if (!c.sizeStock || sizesArray.length === 0) {
        const { sizeStock: _omit, ...rest } = c;
        return rest;
      }
      const ss: Record<string, number> = {};
      sizesArray.forEach(sz => { ss[sz] = Math.max(0, Math.floor(Number(c.sizeStock?.[sz])) || 0); });
      return { ...c, sizeStock: ss, stock: Object.values(ss).reduce((a, b) => a + b, 0) };
    });

    // Con colores cargados, el stock general es la suma exacta del stock de sus colores
    const stockToSave = colorsToSave.length > 0
      ? colorsToSave.reduce((s, c) => s + (typeof c.stock === 'number' ? c.stock : 0), 0)
      : Number(productForm.stock) || 0;

    let updated = [...products];

    if (editingProductId) {
      updated = products.map(p => {
        if (p.id === editingProductId) {
          return {
            ...p,
            title: productForm.title,
            price: Number(productForm.price),
            originalPrice: productForm.originalPrice ? Number(productForm.originalPrice) : undefined,
            divisaPrice: Number(productForm.divisaPrice) > 0 ? Number(productForm.divisaPrice) : undefined,
            cost: Number(productForm.cost) || 0,
            stock: stockToSave,
            category: productForm.category,
            affiliateCommission: 10,
            driveUrl: productForm.driveUrl.trim(),
            description: productForm.description,
            features: featuresArray,
            benefits: benefitsArray,
            badge: productForm.badge || undefined,
            adCopy: productForm.adCopy,
            isBestSeller: productForm.isBestSeller,
            images: imagesArray.length > 0 ? imagesArray : p.images,
            colors: colorsToSave,
            sizes: sizesArray.length > 0 ? sizesArray : undefined,
            demoVideo: demoVideoUrl || undefined,
          };
        }
        return p;
      });
    } else {
      const newProd: Product = {
        id: `prod-${Date.now()}`,
        title: productForm.title,
        price: Number(productForm.price),
        originalPrice: productForm.originalPrice ? Number(productForm.originalPrice) : undefined,
        divisaPrice: Number(productForm.divisaPrice) > 0 ? Number(productForm.divisaPrice) : undefined,
        cost: Number(productForm.cost) || 0,
        stock: stockToSave,
        category: productForm.category,
        affiliateCommission: 10,
            driveUrl: productForm.driveUrl.trim() || undefined,
        description: productForm.description,
        features: featuresArray,
        benefits: benefitsArray,
        badge: productForm.badge || undefined,
        adCopy: productForm.adCopy,
        isBestSeller: productForm.isBestSeller,
        images: imagesArray.length > 0 ? imagesArray : ['/logo-todomax.png'],
        colors: colorsToSave,
        sizes: sizesArray.length > 0 ? sizesArray : undefined,
        demoVideo: demoVideoUrl || undefined,
        paymentMethods: ['Pago Móvil', 'Zelle', 'Binance Pay'],
      };
      updated = [newProd, ...products];
    }

    const wasEditing = !!editingProductId;
    const saved = await syncProducts(updated);
    if (!saved) {
      // No se guardó en Supabase: se conserva el formulario (y las imágenes ya subidas) para reintentar.
      alert('No se pudo guardar el producto en la nube. Revisa tu conexión/sesión e inténtalo de nuevo; tus datos e imágenes siguen en el formulario.');
      return;
    }
    notify(wasEditing ? 'Producto actualizado en la nube' : 'Producto agregado a la nube');
    await cleanupOrphans(products, updated);

    setEditingProductId(null);
    setColorGalleryFor(null);
    setProductForm({
      title: '', price: '', originalPrice: '', divisaPrice: '', cost: '', stock: '',
      category: 'Hogar', affiliateCommission: '10', description: '',
      features: '', benefits: '', badge: '', adCopy: '', driveUrl: '', isBestSeller: false, images: ['', '', '', ''], colors: [], sizes: '', demoVideo: '',
    });
  };

  const formSizes = Array.from(new Set(productForm.sizes.split(/[,\n]/).map(x => x.trim().slice(0, 30)).filter(Boolean)));

  const handleEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    const existingImgs = [...(p.images || [])];
    while (existingImgs.length < 4) existingImgs.push('');

    setProductForm({
      title: p.title,
      price: String(p.price),
      originalPrice: p.originalPrice ? String(p.originalPrice) : '',
      divisaPrice: p.divisaPrice ? String(p.divisaPrice) : '',
      cost: String(p.cost || 0),
      stock: String(p.stock || 0),
      category: p.category,
      affiliateCommission: '10',
      driveUrl: p.driveUrl || '',
      description: p.description,
      features: p.features ? p.features.join('\n') : '',
      benefits: p.benefits ? p.benefits.join('\n') : '',
      badge: p.badge || '',
      adCopy: p.adCopy || '',
      isBestSeller: !!p.isBestSeller,
      images: existingImgs,
      colors: Array.isArray(p.colors) ? p.colors : [],
      sizes: Array.isArray(p.sizes) ? p.sizes.join(', ') : '',
      demoVideo: p.demoVideo || '',
    });
  };

  const handleDeleteProduct = async (id: string) => {
    if (confirm('¿Seguro que deseas eliminar este producto?')) {
      const updated = products.filter(p => p.id !== id);
      const saved = await syncProducts(updated);
      if (saved) await cleanupOrphans(products, updated);
      notify('Producto eliminado de la nube');
    }
  };

  const handleSaveHero = async (e: React.FormEvent) => {
    e.preventDefault();
    let updated: any[];
    if (editingHeroId) {
      updated = heroSlides.map(s => s.id === editingHeroId ? { ...s, ...heroForm } : s);
      setEditingHeroId(null);
      notify('Banner Hero actualizado en la nube');
    } else {
      const newItem = { id: Date.now(), ...heroForm, bgGradient: 'from-slate-900 via-slate-800 to-orange-950' };
      updated = [...heroSlides, newItem];
      notify('Banner Hero agregado en la nube');
    }
    setHeroSlides(updated);
    await syncStoreKey('store_hero_slides', updated);
    setHeroForm({ title: '', subtitle: '', badge: '', btnText: 'Comprar Ahora', btnLink: '/catalogo', desktopImg: '', mobileImg: '', showBtn: true });
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    let updated: any[];
    if (editingOfferId) {
      updated = offers.map(o => o.id === editingOfferId ? { ...o, ...offerForm } : o);
      setEditingOfferId(null);
      notify('Promoción actualizada en la nube');
    } else {
      const newItem = { id: Date.now(), ...offerForm };
      updated = [...offers, newItem];
      notify('Promoción agregada en la nube');
    }
    setOffers(updated);
    await syncStoreKey('store_offers', updated);
    setOfferForm({ tag: '', title: '', desc: '', discount: '', link: '/catalogo', gradient: 'from-slate-900 via-slate-800 to-orange-950', desktopImg: '', mobileImg: '', btnText: 'Aprovechar Oferta', showBtn: true });
  };

  const handleSaveCatBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catBannerForm.category) return;

    let updated: any[];
    if (editingCatBannerId) {
      updated = catBanners.map((c: any) =>
        c.id === editingCatBannerId ? { ...c, ...catBannerForm } : c
      );
      setEditingCatBannerId(null);
      notify('Banner de Catálogo actualizado en la nube');
    } else {
      const newItem = {
        id: `cat-${Date.now()}`,
        category: catBannerForm.category.trim(),
        link: catBannerForm.link || '/catalogo',
        desktopImg: catBannerForm.desktopImg || '',
        mobileImg: catBannerForm.mobileImg || '',
        btnText: catBannerForm.btnText || 'Ver Departamento',
        showBtn: catBannerForm.showBtn,
      };
      updated = [...catBanners, newItem];
      notify(`Banner para "${catBannerForm.category}" agregado con éxito`);
    }

    setCatBanners(updated);
    await syncStoreKey('store_cat_slides', updated);
    setCatBannerForm({ category: 'Todos', link: '/catalogo', desktopImg: '', mobileImg: '', btnText: 'Ver Departamento', showBtn: true });
  };

  const handleSaveMarketingConfig = async () => {
    const configData = { metaPixelId: metaPixelId.trim(), adSpend: adSpendInput };
    safeLocalStorageSet('store_ad_spend', adSpendInput);
    safeLocalStorageSet('todomax_meta_pixel', metaPixelId.trim());
    await syncStoreKey('store_marketing_config', configData);
    notify('Configuración guardada en la nube');
  };

  const calcularComisionOrden = (order: Order) => {
    if (order.financials?.commission !== undefined) {
      return Number(order.financials.commission);
    }
    return order.financials.total * siteConfig.affiliateCommissionRate;
  };

  const totalVentasConfirmadas = orders
    .filter(o => o.status !== 'Cancelado' && o.status !== 'Pendiente de verificación')
    .reduce((acc, o) => acc + o.financials.total, 0);

  const totalCostoMercancia = orders
    .filter(o => o.status !== 'Cancelado' && o.status !== 'Pendiente de verificación')
    .reduce((acc, o) => acc + o.financials.cost, 0);

  const totalComisionesAfiliados = orders
    .filter(o => o.status === 'Entregado' && o.attribution?.affiliateCode && o.attribution.affiliateCode !== 'DIRECTO')
    .reduce((acc, o) => acc + calcularComisionOrden(o), 0);

  const utilidadNetaEstimada = totalVentasConfirmadas - totalCostoMercancia - totalComisionesAfiliados - adSpendInput;

  const filteredOrders = orders.filter(o => {
    const matchesFilter = orderFilter === 'Todos' || o.status === orderFilter;
    const matchesSearch = searchTerm === '' || 
      o.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.customer.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.customer.cedula.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (o.attribution?.affiliateCode || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const crmCustomers = Array.from(new Set(orders.map(o => o.customer.cedula))).map(cedula => {
    const clienteOrders = orders.filter(o => o.customer.cedula === cedula);
    const firstOrder = clienteOrders[0];
    const totalSpent = clienteOrders
      .filter(o => o.status !== 'Cancelado')
      .reduce((sum, o) => sum + o.financials.total, 0);

    return {
      cedula,
      nombre: `${firstOrder.customer.nombre} ${firstOrder.customer.apellido}`,
      telefono: firstOrder.customer.telefono,
      ciudad: [firstOrder.shipping.ciudad, firstOrder.shipping.estado].filter(Boolean).join(', ') || 'Retiro en Tienda',
      pedidosCount: clienteOrders.length,
      totalSpent,
      ultimoPedido: clienteOrders[0].date,
    };
  });

  const allAffiliateCodesSet = new Set<string>();
  registeredAffiliates.forEach(a => {
    if (a.codigo) allAffiliateCodesSet.add(a.codigo);
  });
  orders.forEach(o => {
    const code = o.attribution?.affiliateCode;
    if (code && code !== 'DIRECTO') allAffiliateCodesSet.add(code);
  });

  const affiliateStats = Array.from(allAffiliateCodesSet).map(code => {
    const regInfo = registeredAffiliates.find(a => a.codigo === code);
    const afOrders = orders.filter(o => o.attribution?.affiliateCode === code);
    const confirmedOrders = afOrders.filter(o => o.status === 'Entregado');
    const pendingOrders = afOrders.filter(o => o.status !== 'Cancelado' && o.status !== 'Entregado');
    const totalVendido = confirmedOrders.reduce((sum, o) => sum + o.financials.total, 0);
    const comisionAcumulada = confirmedOrders.reduce((sum, o) => sum + calcularComisionOrden(o), 0);
    const totalPagado = Number(paidAffiliateMap[code] || 0);
    const comisionDisponible = Math.max(0, comisionAcumulada - totalPagado);
    const isPaid = comisionAcumulada > 0 && comisionDisponible <= 0;

    return {
      codigo: code,
      nombre: regInfo?.nombre || 'Afiliado Independiente',
      email: regInfo?.email || 'N/A',
      totalOrdenes: afOrders.length,
      entregadas: confirmedOrders.length,
      pendientes: pendingOrders.length,
      totalVendido,
      comisionAcumulada,
      totalPagado,
      comisionDisponible,
      isPaid,
    };
  });

  const handleMarcarPagadoAfiliado = async (code: string, montoTotal: number) => {
    const updatedPaidMap = { ...paidAffiliateMap, [code]: montoTotal };
    setPaidAffiliateMap(updatedPaidMap);
    await syncStoreKey('store_paid_affiliates', updatedPaidMap);
    notify(`Comisiones del afiliado [${code}] liquidadas con éxito ($${montoTotal.toFixed(2)} acumulado).`);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-800 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-16 h-16 bg-orange-100 text-orange-600 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
              <Lock className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-black text-slate-900">Panel Central TodoMax</h1>
            <p className="text-xs text-slate-500 font-medium">Acceso para Gerencia, Logística y Marketing</p>
          </div>

          {notification && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl text-center">
              {notification}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">Contraseña de Acceso</label>
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Ingresa tu clave de acceso..."
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:border-orange-500"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 bg-slate-900 hover:bg-orange-500 text-white rounded-xl font-black text-xs transition-colors cursor-pointer shadow-md"
            >
              Iniciar Sesión
            </button>
          </form>

          <div className="text-center pt-2">
            <Link href="/" className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center justify-center gap-1">
              <ArrowLeft className="w-3.5 h-3.5" /> Volver a la Tienda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20">
      <header className="bg-slate-900 text-white px-6 md:px-12 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-50 shadow-md">
        <div className="flex items-center gap-4">
          <Link href="/" className="text-lg md:text-xl font-black tracking-tight flex items-center gap-2">
            <span className="text-orange-500">TODOMAX</span> ERP
          </Link>
          <span className="bg-white/10 text-orange-400 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider">
            Rol: {currentRole}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link href="/" target="_blank" className="text-xs font-bold text-slate-300 hover:text-white flex items-center gap-1">
            <span>Ver Tienda</span> <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            onClick={handleLogout}
            className="text-xs font-bold bg-white/10 hover:bg-red-500/80 text-white px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            Cerrar Sesión
          </button>
        </div>
      </header>

      <nav className="bg-white border-b border-slate-200 px-6 md:px-12 py-2 overflow-x-auto scrollbar-hide shadow-xs">
        <div className="flex items-center gap-2 min-w-max">
          {(currentRole === 'Super Admin' || currentRole === 'Logística y Pagos') && (
            <>
              <button
                onClick={() => setActiveTab('pedidos')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'pedidos' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                <span>1. Pedidos ({orders.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('inventario')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'inventario' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Package className="w-4 h-4" />
                <span>2. Inventario ({products.length})</span>
              </button>
            </>
          )}

          {(currentRole === 'Super Admin' || currentRole === 'Marketing y Afiliados') && (
            <>
              <button
                onClick={() => setActiveTab('afiliados')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'afiliados' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>3. Afiliados ({affiliateStats.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('publicidad')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'publicidad' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Megaphone className="w-4 h-4" />
                <span>4. Marketing, Banners y Píxeles</span>
              </button>
            </>
          )}

          {(currentRole === 'Super Admin' || currentRole === 'Logística y Pagos') && (
            <button
              onClick={() => setActiveTab('crm')}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'crm' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>5. Clientes CRM ({crmCustomers.length})</span>
            </button>
          )}

          {currentRole === 'Super Admin' && (
            <>
              <button
                onClick={() => setActiveTab('finanzas')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'finanzas' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <span>6. Finanzas & Rentabilidad</span>
              </button>

              <button
                onClick={() => setActiveTab('ajustes')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'ajustes' ? 'bg-orange-500 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>7. Ajustes de Tienda</span>
              </button>
            </>
          )}
        </div>
      </nav>

      <main className="w-full px-4 md:px-12 lg:px-16 py-8">
        {notification && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center justify-between shadow-xs">
            <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {notification}</span>
            <button onClick={() => setNotification('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* TAB PUBLICIDAD / BANNERS */}
        {activeTab === 'publicidad' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* HERO BANNERS */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-orange-500"/>
                  <h3 className="text-lg font-black text-slate-900">Banners Principales (Hero)</h3>
                </div>
                {heroSlides.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm('¿Deseas eliminar TODOS los banners Hero antiguos para crearlos de nuevo limpios?')) {
                        setHeroSlides([]);
                        await syncStoreKey('store_hero_slides', []);
                        notify('Banners Hero eliminados por completo.');
                      }
                    }}
                    className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                  >
                    Borrar todos los viejos
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveHero} className="space-y-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div><label className="block font-bold uppercase mb-1">Título Grande (Opcional)</label><input type="text" value={heroForm.title} onChange={e => setHeroForm({...heroForm, title: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="Deja en blanco si tu banner ya tiene textos" /></div>
                <div><label className="block font-bold uppercase mb-1">Subtítulo (Opcional)</label><input type="text" value={heroForm.subtitle} onChange={e => setHeroForm({...heroForm, subtitle: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" /></div>
                
                <div className="flex items-center gap-2 pt-1 pb-1">
                  <input
                    type="checkbox"
                    id="heroShowBtn"
                    checked={heroForm.showBtn}
                    onChange={e => setHeroForm({...heroForm, showBtn: e.target.checked})}
                  />
                  <label htmlFor="heroShowBtn" className="font-bold text-slate-700 cursor-pointer">
                    Mostrar botón en la esquina inferior izquierda
                  </label>
                </div>

                {heroForm.showBtn && (
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="block font-bold uppercase mb-1">Texto Botón</label><input type="text" value={heroForm.btnText} onChange={e => setHeroForm({...heroForm, btnText: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="Comprar Ahora" /></div>
                    <div><label className="block font-bold uppercase mb-1">Enlace Botón</label><input type="text" value={heroForm.btnLink} onChange={e => setHeroForm({...heroForm, btnLink: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="/catalogo" /></div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block font-bold uppercase mb-1">Imagen PC (Full HD)</label>
                    <input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setHeroForm({...heroForm, desktopImg: url}))} />
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Imagen Móvil</label>
                    <input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setHeroForm({...heroForm, mobileImg: url}))} />
                  </div>
                </div>

                <button type="submit" className="w-full py-3 bg-slate-900 hover:bg-orange-500 text-white font-black rounded-xl cursor-pointer transition-colors">
                  {editingHeroId ? 'Actualizar Banner Hero' : 'Agregar Banner Hero'}
                </button>
              </form>

              <div className="space-y-3 mt-6 max-h-[350px] overflow-y-auto pr-2">
                {heroSlides.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4 font-bold">No hay banners activos en el Hero.</p>
                ) : (
                  heroSlides.map(s => (
                    <div key={s.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-xl bg-slate-50">
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-10 bg-slate-200 rounded-lg overflow-hidden border flex-shrink-0">
                          {s.desktopImg ? <img src={s.desktopImg} alt="Hero" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[8px] text-slate-400">Sin Foto</div>}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-black text-slate-800 text-[11px]">{s.title || s.badge || 'Banner Hero'}</span>
                          <span className="text-[9px] text-slate-500">{s.btnText || 'Comprar Ahora'} • {s.btnLink || '/catalogo'}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => { setEditingHeroId(s.id); setHeroForm({ title: s.title || '', subtitle: s.subtitle || '', badge: s.badge || '', btnText: s.btnText || 'Comprar Ahora', btnLink: s.btnLink || '/catalogo', desktopImg: s.desktopImg || '', mobileImg: s.mobileImg || '', showBtn: s.showBtn !== false }); }} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg cursor-pointer">
                          <Pencil className="w-4 h-4"/>
                        </button>
                        <button type="button" onClick={async () => { if(confirm('¿Eliminar banner?')){ const u = heroSlides.filter(x => x.id !== s.id); setHeroSlides(u); await syncStoreKey('store_hero_slides', u); notify('Banner eliminado'); } }} className="p-1.5 text-red-500 hover:bg-red-100 rounded-lg cursor-pointer">
                          <Trash2 className="w-4 h-4"/>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* OFFERS BANNERS */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-orange-500"/>
                  <h3 className="text-lg font-black text-slate-900">Promociones y Combos</h3>
                </div>
                {offers.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm('¿Deseas eliminar TODAS las promociones antiguas?')) {
                        setOffers([]);
                        await syncStoreKey('store_offers', []);
                        notify('Ofertas eliminadas por completo.');
                      }
                    }}
                    className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                  >
                    Borrar todas las viejas
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveOffer} className="space-y-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div><label className="block font-bold uppercase mb-1">Título (Opcional)</label><input type="text" value={offerForm.title} onChange={e => setOfferForm({...offerForm, title: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="Deja en blanco si tu imagen ya tiene textos" /></div>
                <div><label className="block font-bold uppercase mb-1">Descripción</label><input type="text" value={offerForm.desc} onChange={e => setOfferForm({...offerForm, desc: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block font-bold uppercase mb-1">Tag</label><input type="text" value={offerForm.tag} onChange={e => setOfferForm({...offerForm, tag: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" /></div>
                  <div><label className="block font-bold uppercase mb-1">Descuento</label><input type="text" value={offerForm.discount} onChange={e => setOfferForm({...offerForm, discount: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" /></div>
                </div>

                <div className="flex items-center gap-2 pt-1 pb-1">
                  <input
                    type="checkbox"
                    id="offerShowBtn"
                    checked={offerForm.showBtn}
                    onChange={e => setOfferForm({...offerForm, showBtn: e.target.checked})}
                  />
                  <label htmlFor="offerShowBtn" className="font-bold text-slate-700 cursor-pointer">
                    Mostrar botón en la esquina inferior izquierda
                  </label>
                </div>

                {offerForm.showBtn && (
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="block font-bold uppercase mb-1">Texto Botón</label><input type="text" value={offerForm.btnText} onChange={e => setOfferForm({...offerForm, btnText: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="Aprovechar Oferta" /></div>
                    <div><label className="block font-bold uppercase mb-1">Enlace</label><input type="text" value={offerForm.link} onChange={e => setOfferForm({...offerForm, link: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="/catalogo" /></div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div><label className="block font-bold uppercase mb-1">Imagen PC (Full HD)</label><input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setOfferForm({...offerForm, desktopImg: url}))} /></div>
                  <div><label className="block font-bold uppercase mb-1">Imagen Móvil</label><input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setOfferForm({...offerForm, mobileImg: url}))} /></div>
                </div>

                <button type="submit" className="w-full py-3 bg-slate-900 hover:bg-orange-500 text-white font-black rounded-xl cursor-pointer transition-colors">
                  {editingOfferId ? 'Actualizar Oferta' : 'Agregar Oferta'}
                </button>
              </form>

              <div className="space-y-3 mt-6 max-h-[350px] overflow-y-auto pr-2">
                {offers.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4 font-bold">No hay ofertas activas.</p>
                ) : (
                  offers.map(o => (
                    <div key={o.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-xl bg-slate-50">
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-10 bg-slate-200 rounded-lg overflow-hidden border flex-shrink-0">
                          {o.desktopImg ? <img src={o.desktopImg} alt="Oferta" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[8px] text-slate-400">Sin Foto</div>}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-black text-slate-800 text-[11px]">{o.title || 'Oferta'}</span>
                          <span className="text-[9px] text-orange-600 font-bold">{o.btnText || 'Aprovechar Oferta'} • {o.discount || 'Promo'}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => { setEditingOfferId(o.id); setOfferForm({ tag: o.tag || '', title: o.title || '', desc: o.desc || '', discount: o.discount || '', link: o.link || '/catalogo', gradient: o.gradient || 'from-slate-900 via-slate-800 to-orange-950', desktopImg: o.desktopImg || '', mobileImg: o.mobileImg || '', btnText: o.btnText || 'Aprovechar Oferta', showBtn: o.showBtn !== false }); }} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg cursor-pointer">
                          <Pencil className="w-4 h-4"/>
                        </button>
                        <button type="button" onClick={async () => { if(confirm('¿Eliminar oferta?')){ const u = offers.filter(x => x.id !== o.id); setOffers(u); await syncStoreKey('store_offers', u); notify('Oferta eliminada'); } }} className="p-1.5 text-red-500 hover:bg-red-100 rounded-lg cursor-pointer">
                          <Trash2 className="w-4 h-4"/>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* CATALOG BANNERS */}
            <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-orange-500" />
                  <h3 className="text-lg font-black text-slate-900">Banners del Catálogo (Rotan en el Hero Superior)</h3>
                </div>
                {catBanners.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm('¿Deseas eliminar TODOS los banners de catálogo antiguos?')) {
                        setCatBanners([]);
                        await syncStoreKey('store_cat_slides', []);
                        notify('Banners de catálogo eliminados por completo.');
                      }
                    }}
                    className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer"
                  >
                    Borrar todos los viejos
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveCatBanner} className="space-y-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold uppercase mb-1">Categoría</label>
                    <select required value={catBannerForm.category} onChange={e => setCatBannerForm({...catBannerForm, category: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white">
                      <option value="Todos">Todos (General)</option>
                      {categories.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div><label className="block font-bold uppercase mb-1">Enlace</label><input type="text" value={catBannerForm.link} onChange={e => setCatBannerForm({...catBannerForm, link: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="/catalogo" /></div>
                </div>

                <div className="flex items-center gap-2 pt-1 pb-1">
                  <input
                    type="checkbox"
                    id="catShowBtn"
                    checked={catBannerForm.showBtn}
                    onChange={e => setCatBannerForm({...catBannerForm, showBtn: e.target.checked})}
                  />
                  <label htmlFor="catShowBtn" className="font-bold text-slate-700 cursor-pointer">
                    Mostrar botón en la esquina inferior izquierda
                  </label>
                </div>

                {catBannerForm.showBtn && (
                  <div>
                    <label className="block font-bold uppercase mb-1">Texto del Botón</label>
                    <input type="text" value={catBannerForm.btnText} onChange={e => setCatBannerForm({...catBannerForm, btnText: e.target.value})} className="w-full px-3 py-2 border rounded-xl bg-white" placeholder="Ej. Ver Departamento" />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div><label className="block font-bold uppercase mb-1">Imagen PC (Full HD)</label><input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setCatBannerForm({...catBannerForm, desktopImg: url}))} /></div>
                  <div><label className="block font-bold uppercase mb-1">Imagen Móvil</label><input type="file" accept="image/*" onChange={e => handleMediaUpload(e, url => setCatBannerForm({...catBannerForm, mobileImg: url}))} /></div>
                </div>
                <button type="submit" className="w-full py-3 bg-slate-900 hover:bg-orange-500 text-white font-black rounded-xl cursor-pointer transition-colors">
                  {editingCatBannerId ? 'Actualizar Banner Catálogo' : 'Agregar Banner Catálogo'}
                </button>
              </form>

              <div className="space-y-3 mt-6 max-h-[350px] overflow-y-auto pr-2">
                {catBanners.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4 font-bold">No hay banners de catálogo registrados.</p>
                ) : (
                  catBanners.map(c => (
                    <div key={c.id} className="flex items-center justify-between p-3 border border-slate-200 rounded-xl bg-white">
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-10 bg-slate-100 rounded-lg overflow-hidden border flex-shrink-0">
                          {c.desktopImg || c.mobileImg ? <img src={c.desktopImg || c.mobileImg} alt="CatBanner" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[8px] text-slate-400">Sin Foto</div>}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-black text-slate-800 text-[11px]">{c.category}</span>
                          <span className="text-[9px] text-slate-500">{c.btnText || 'Ver Departamento'} • {c.link}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => { setEditingCatBannerId(c.id); setCatBannerForm({ category: c.category || 'Todos', link: c.link || '/catalogo', desktopImg: c.desktopImg || '', mobileImg: c.mobileImg || '', btnText: c.btnText || 'Ver Departamento', showBtn: c.showBtn !== false }); }} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg cursor-pointer">
                          <Pencil className="w-4 h-4"/>
                        </button>
                        <button type="button" onClick={async () => { if(confirm('¿Eliminar banner?')){ const u = catBanners.filter(x => x.id !== c.id); setCatBanners(u); await syncStoreKey('store_cat_slides', u); notify('Banner eliminado'); } }} className="p-1.5 text-red-500 hover:bg-red-100 rounded-lg cursor-pointer">
                          <Trash2 className="w-4 h-4"/>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB PEDIDOS */}
        {activeTab === 'pedidos' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">Tráfico Real del Sitio</h3>
                <button
                  type="button"
                  onClick={loadVisitStats}
                  disabled={visitsLoading}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {visitsLoading ? 'Actualizando...' : 'Actualizar'}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-2xl font-black text-slate-900">{visitStats ? visitStats.totalReal.toLocaleString('es-VE') : '—'}</p>
                  <p className="text-[11px] font-semibold text-slate-500">Visitas totales</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-2xl font-black text-slate-900">{visitStats ? visitStats.todayReal.toLocaleString('es-VE') : '—'}</p>
                  <p className="text-[11px] font-semibold text-slate-500">Visitas hoy</p>
                </div>
                <div className="rounded-xl bg-emerald-50 p-3">
                  <p className="text-2xl font-black text-emerald-700">{visitStats ? visitStats.activeNowReal : '—'}</p>
                  <p className="text-[11px] font-semibold text-emerald-700">Activos (10 min)</p>
                </div>
              </div>
            </div>
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black text-slate-900">Gestión Central de Pedidos</h2>
                <p className="text-xs text-slate-500 font-medium">Valida comprobantes de pago y registra números de guía.</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {['Todos', 'Pendiente de verificación', 'Pago Aprobado', 'Despachado', 'Entregado', 'Cancelado'].map(f => (
                  <button
                    key={f}
                    onClick={() => setOrderFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      orderFilter === f ? 'bg-slate-900 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white p-3 rounded-2xl border border-slate-200 flex items-center gap-3">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar por ID de orden, nombre, cédula o código de afiliado..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full text-xs font-semibold outline-none bg-transparent"
              />
              {searchTerm && <button onClick={() => setSearchTerm('')} className="cursor-pointer"><X className="w-4 h-4 text-slate-400" /></button>}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-black tracking-wider text-[10px]">
                  <tr>
                    <th className="p-4">Orden</th>
                    <th className="p-4">Cliente</th>
                    <th className="p-4">Productos</th>
                    <th className="p-4">Total</th>
                    <th className="p-4">Pago / Ref</th>
                    <th className="p-4">Estado</th>
                    <th className="p-4">Canal / Afiliado</th>
                    <th className="p-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400 font-bold">
                        No hay pedidos con el filtro actual.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map(order => (
                      <tr key={order.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4 font-black text-slate-900 whitespace-nowrap">
                          {order.id}
                          <span className="block text-[10px] text-slate-400 font-normal">
                            {new Date(order.date).toLocaleDateString()}
                          </span>
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className="font-bold text-slate-800 block">{order.customer.nombre} {order.customer.apellido}</span>
                          <span className="text-[10px] text-slate-400">{order.customer.cedula} • {order.customer.telefono}</span>
                        </td>
                        <td className="p-4">
                          <div className="min-w-[200px] max-w-[280px] space-y-1 text-xs">
                            {order.items.slice(0, 2).map((it, idx) => (
                              <p key={idx} className="leading-snug break-words">
                                <span className="font-black">{it.quantity}x</span> {it.title}
                                {it.selectedColor ? ` · Color: ${it.selectedColor}` : ''}
                                {it.selectedSize ? ` · Talla: ${it.selectedSize}` : ''}
                              </p>
                            ))}
                            {order.items.length > 2 && (
                              <button
                                type="button"
                                onClick={() => openOrder(order)}
                                className="inline-block px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[10px] font-black cursor-pointer hover:bg-orange-200"
                              >
                                +{order.items.length - 2} más — Ver detalle
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-4 font-black text-slate-900 whitespace-nowrap">
                          ${order.financials.total.toFixed(2)}
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className="font-bold block text-slate-800">{order.payment.method}</span>
                          <span className="text-[10px] text-slate-500">Ref: {order.payment.reference}</span>
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                            order.status === 'Pendiente de verificación' ? 'bg-amber-100 text-amber-700' :
                            order.status === 'Pago Aprobado' ? 'bg-blue-100 text-blue-700' :
                            order.status === 'Despachado' ? 'bg-purple-100 text-purple-700' :
                            order.status === 'Entregado' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                          }`}>
                            {order.status}
                          </span>
                        </td>
                        <td className="p-4 whitespace-nowrap">
                          <span className="font-bold text-orange-600 block">{order.attribution?.affiliateCode || 'DIRECTO'}</span>
                        </td>
                        <td className="p-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => openOrder(order)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-orange-500 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                          >
                            Administrar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {selectedOrder && (
              <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-3xl p-6 md:p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-6 shadow-2xl border border-slate-100">
                  <div className="flex items-center justify-between border-b pb-4">
                    <div>
                      <span className="text-[10px] font-black uppercase text-orange-500 tracking-wider">Detalle Operativo</span>
                      <h3 className="text-xl font-black text-slate-900">Orden {selectedOrder.id}</h3>
                    </div>
                    <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                      <X className="w-6 h-6" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    <div>
                      <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">Cliente</p>
                      <p className="font-black text-slate-800 text-sm">{selectedOrder.customer.nombre} {selectedOrder.customer.apellido}</p>
                      <p>Cédula: {selectedOrder.customer.cedula}</p>
                      <p>WhatsApp: {selectedOrder.customer.telefono}</p>
                    </div>
                    <div>
                      <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">Destino ({selectedOrder.shipping.courier})</p>
                      <p className="font-bold text-slate-800">{[selectedOrder.shipping.estado, selectedOrder.shipping.ciudad].filter(Boolean).join(', ')}</p>
                      <p className="text-slate-600">{selectedOrder.shipping.direccion}</p>
                      {selectedOrder.shipping.trackingNumber && (
                        <p className="text-purple-700 font-black mt-1">Guía: {selectedOrder.shipping.trackingNumber}</p>
                      )}
                    </div>
                  </div>

                  <div className="bg-orange-50 border border-orange-200 p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">Método de pago</p>
                      <p className="font-black text-slate-900 text-sm">{selectedOrder.payment?.method || '—'}</p>
                    </div>
                    <div>
                      <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">N° de Referencia</p>
                      <p className="font-black text-slate-900 text-lg tracking-wide break-all">{selectedOrder.payment?.reference || 'Sin referencia'}</p>
                    </div>
                    <div>
                      <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">Monto</p>
                      <p className="font-black text-emerald-700 text-sm">${Number(selectedOrder.financials?.total || 0).toFixed(2)}</p>
                    </div>
                  </div>

                  {(() => {
                    const totalUsd = Number(selectedOrder.financials?.total || 0);
                    const esBs = /pago m[oó]vil|transferencia/i.test(selectedOrder.payment?.method || '');
                    const tasa = Number(selectedOrder.financials?.tasaBcv) || tasaBcv || 0;
                    const totalBs = selectedOrder.financials?.totalBs || (tasa ? totalUsd * tasa : 0);
                    return (
                      <div className="border border-slate-200 rounded-2xl overflow-hidden">
                        <h4 className="text-xs font-black uppercase text-slate-500 bg-slate-50 px-4 py-2 border-b border-slate-200">
                          Productos del pedido
                        </h4>
                        <ul className="divide-y divide-slate-100">
                          {selectedOrder.items.map((it, idx) => (
                            <li key={idx} className="px-4 py-3 text-xs flex items-start justify-between gap-3">
                              <div className="min-w-0 break-words">
                                <p className="font-bold text-slate-800">
                                  <span className="font-black text-orange-600">{it.quantity}x</span> {it.title}
                                </p>
                                {(it.selectedColor || it.selectedSize) && (
                                  <p className="text-slate-500">
                                    {it.selectedColor ? `Color: ${it.selectedColor}` : ''}
                                    {it.selectedColor && it.selectedSize ? ' · ' : ''}
                                    {it.selectedSize ? `Talla: ${it.selectedSize}` : ''}
                                  </p>
                                )}
                              </div>
                              <div className="text-right whitespace-nowrap">
                                <p className="text-slate-500">${Number(it.price || 0).toFixed(2)} c/u</p>
                                <p className="font-black text-slate-900">${(Number(it.price || 0) * it.quantity).toFixed(2)}</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                        <div className="px-4 py-3 bg-emerald-50 border-t border-emerald-200 text-xs flex items-center justify-between gap-3">
                          <span className="font-black uppercase text-slate-600">Total del pedido</span>
                          <span className="text-right">
                            <span className="block font-black text-emerald-700 text-base">${totalUsd.toFixed(2)}</span>
                            {esBs && totalBs > 0 && (
                              <span className="block font-black text-slate-800">
                                Monto esperado: Bs. {Number(totalBs).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            )}
                            {esBs && !(totalBs > 0) && (
                              <span className="block text-amber-700 font-bold">Tasa BCV no disponible</span>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {!selectedOrder.payment?.receiptImage && selectedOrder.payment?.method === 'Efectivo al retirar' && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl p-4 text-xs font-black text-center">
                      💵 Pago en efectivo al retirar en tienda
                    </div>
                  )}

                  {selectedOrder.payment?.receiptImage && (
                    <div>
                      <h4 className="text-xs font-black uppercase text-slate-500 mb-2">Comprobante de Pago Adjunto</h4>
                      <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 flex flex-col items-center gap-3">
                        <a href={selectedOrder.payment.receiptImage} target="_blank" rel="noopener noreferrer" title="Abrir en tamaño completo">
                          <img src={selectedOrder.payment.receiptImage} alt="Comprobante" className="max-h-96 w-auto object-contain rounded-xl shadow-sm cursor-zoom-in" />
                        </a>
                        <div className="flex flex-wrap justify-center gap-2">
                          <a
                            href={selectedOrder.payment.receiptImage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-4 py-2 bg-slate-900 hover:bg-slate-700 text-white font-black text-xs rounded-xl transition-colors"
                          >
                            Ver en tamaño completo
                          </a>
                          <button
                            type="button"
                            onClick={() => descargarComprobante(selectedOrder.payment.receiptImage as string, selectedOrder.id)}
                            className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
                          >
                            Descargar comprobante
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 pt-2">
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-black uppercase text-slate-500">Cambiar paso (puedes volver a cualquier estado para rectificar)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(['Pendiente de verificación', 'Pago Aprobado', 'En Preparación', 'Despachado', 'Entregado', 'Cancelado'] as Order['status'][]).map(st => {
                          const esActual = selectedOrder.status === st;
                          const requiereMonto =
                            selectedOrder.status === 'Pendiente de verificación' &&
                            st !== 'Pendiente de verificación' && st !== 'Cancelado' &&
                            selectedOrder.payment?.method !== 'Efectivo al retirar' && !montoVerificado;
                          return (
                            <button
                              key={st}
                              type="button"
                              disabled={esActual || requiereMonto}
                              title={requiereMonto ? 'Confirma la verificación del monto primero' : undefined}
                              onClick={() => actualizarEstadoPedido(selectedOrder.id, st)}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                esActual ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-40'
                              }`}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedOrder.status === 'Pendiente de verificación' && selectedOrder.payment?.method !== 'Efectivo al retirar' && (() => {
                        const totalUsd = Number(selectedOrder.financials?.total || 0);
                        const esBs = /pago m[oó]vil|transferencia/i.test(selectedOrder.payment?.method || '');
                        const tasa = Number(selectedOrder.financials?.tasaBcv) || tasaBcv || 0;
                        const totalBs = selectedOrder.financials?.totalBs || (tasa ? totalUsd * tasa : 0);
                        return (
                          <div className="w-full bg-amber-50 border border-amber-300 rounded-2xl p-4 text-xs space-y-3">
                            <p className="font-black text-amber-900">
                              ⚠️ Verifica que hayas recibido exactamente: ${totalUsd.toFixed(2)}
                              {esBs && totalBs > 0
                                ? ` / Bs. ${Number(totalBs).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                : ''}
                            </p>
                            <label className="flex items-start gap-2 cursor-pointer font-bold text-slate-800">
                              <input
                                type="checkbox"
                                checked={montoVerificado}
                                onChange={e => setMontoVerificado(e.target.checked)}
                                className="mt-0.5 w-4 h-4 accent-emerald-600"
                              />
                              <span>Confirmo que revisé el comprobante y el monto recibido coincide exactamente con el total.</span>
                            </label>
                          </div>
                        );
                      })()}

                      {selectedOrder.status === 'Pendiente de verificación' && (
                        <button
                          disabled={selectedOrder.payment?.method !== 'Efectivo al retirar' && !montoVerificado}
                          onClick={() => {
                            actualizarEstadoPedido(selectedOrder.id, 'Pago Aprobado');
                            enviarNotificacionCliente(selectedOrder, 'aprobado');
                          }}
                          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-emerald-600"
                        >
                          <CheckCircle className="w-4 h-4" />
                          <span>Validar Pago y Notificar</span>
                        </button>
                      )}

                      {selectedOrder.status === 'Pago Aprobado' && esRetiroEnTienda(selectedOrder) && (
                        <button
                          onClick={() => {
                            actualizarEstadoPedido(selectedOrder.id, 'Despachado');
                            enviarNotificacionCliente(selectedOrder, 'retiro');
                          }}
                          className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
                        >
                          Marcar listo para retirar y Notificar
                        </button>
                      )}

                      {selectedOrder.status === 'Pago Aprobado' && !esRetiroEnTienda(selectedOrder) && (
                        <div className="w-full flex gap-2">
                          <input
                            type="text"
                            placeholder="Ingresa N° Guía de envío (MRW/Zoom)..."
                            value={trackingInput}
                            onChange={e => setTrackingInput(e.target.value)}
                            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                          />
                          <button
                            onClick={() => {
                              if (!trackingInput) return alert('Ingresa el número de guía');
                              actualizarEstadoPedido(selectedOrder.id, 'Despachado', trackingInput);
                              enviarNotificacionCliente({
                                ...selectedOrder,
                                shipping: { ...selectedOrder.shipping, trackingNumber: trackingInput }
                              }, 'despacho');
                              setTrackingInput('');
                            }}
                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
                          >
                            Registrar Guía
                          </button>
                        </div>
                      )}

                      {selectedOrder.status === 'Despachado' && (
                        <button
                          onClick={() => actualizarEstadoPedido(selectedOrder.id, 'Entregado')}
                          className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
                        >
                          Marcar como Entregado
                        </button>
                      )}

                      {selectedOrder.status !== 'Cancelado' && (
                        <button
                          onClick={() => actualizarEstadoPedido(selectedOrder.id, 'Cancelado')}
                          className="px-4 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs rounded-xl transition-colors cursor-pointer"
                        >
                          Cancelar Pedido
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB INVENTARIO */}
        {activeTab === 'inventario' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs h-fit space-y-4">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                {editingProductId ? <Pencil className="w-4 h-4 text-orange-500" /> : <Plus className="w-4 h-4 text-orange-500" />}
                {editingProductId ? 'Editar Producto' : 'Nuevo Producto'}
              </h3>

              <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Título</label>
                  <input
                    type="text"
                    required
                    value={productForm.title}
                    onChange={e => setProductForm({ ...productForm, title: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    placeholder="Ej. Mini UPS 12V..."
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-500 uppercase mb-1">Precio ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={productForm.price}
                      onChange={e => setProductForm({ ...productForm, price: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-500 uppercase mb-1">Oferta en Divisas ($)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="Opcional"
                      value={productForm.divisaPrice}
                      onChange={e => setProductForm({ ...productForm, divisaPrice: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-500 uppercase mb-1">Antes ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={productForm.originalPrice}
                      onChange={e => setProductForm({ ...productForm, originalPrice: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-500 uppercase mb-1">Costo ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={productForm.cost}
                      onChange={e => setProductForm({ ...productForm, cost: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-500 uppercase mb-1">Stock Disponible</label>
                    <input
                      type="number"
                      required
                      value={productForm.colors.length > 0
                        ? productForm.colors.reduce((s, x) => s + (typeof x.stock === 'number' ? x.stock : 0), 0)
                        : productForm.stock}
                      readOnly={productForm.colors.length > 0}
                      onChange={e => { if (productForm.colors.length === 0) setProductForm({ ...productForm, stock: e.target.value }); }}
                      className={`w-full px-3 py-2 border rounded-xl font-semibold ${productForm.colors.length > 0 ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50'}`}
                    />
                    {productForm.colors.length > 0 && (
                      <p className="mt-1 text-[10px] text-slate-400">Calculado automáticamente según colores/tallas</p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-slate-500 uppercase">Categoría</label>
                      {currentRole === 'Super Admin' && (
                        <button type="button" onClick={() => setShowCatModal(true)} className="text-[10px] font-black text-orange-500 hover:underline cursor-pointer">
                          Gestionar
                        </button>
                      )}
                    </div>
                    <select
                      value={productForm.category}
                      onChange={e => setProductForm({ ...productForm, category: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    >
                      {(categories.includes(productForm.category) ? categories : [...categories, productForm.category]).map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Enlace de material para afiliados (Google Drive)</label>
                  <input
                    type="url"
                    placeholder="https://drive.google.com/..."
                    value={productForm.driveUrl}
                    onChange={e => setProductForm({ ...productForm, driveUrl: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-medium"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Material de redes sociales (fotos/videos). Se muestra en el Panel de Afiliados. Comisión de afiliados: fija {siteConfig.affiliateCommissionRate * 100}%.</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Tallas disponibles (opcional)</label>
                  <input
                    type="text"
                    placeholder="Separadas por coma. Ej: S, M, L, XL  o  38, 40, 42"
                    value={productForm.sizes}
                    onChange={e => setProductForm({ ...productForm, sizes: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-medium"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Si lo dejas vacío, el producto no muestra tallas.</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Colores disponibles (opcional)</label>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {QUICK_COLORS.map(c => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => addProductColor(c)}
                        className="flex items-center gap-1.5 border border-slate-300 hover:border-orange-500 px-2 py-1 rounded-lg font-bold text-slate-700 cursor-pointer"
                      >
                        <span className="w-4 h-4 rounded-full border border-slate-300" style={{ backgroundColor: c.hex }} />
                        {c.name}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <input
                      type="text"
                      placeholder="Otro color (ej. Turquesa)"
                      value={customColorName}
                      onChange={e => setCustomColorName(e.target.value)}
                      className="flex-1 min-w-[140px] px-3 py-2 bg-slate-50 border rounded-xl font-medium"
                    />
                    <input
                      type="color"
                      value={customColorHex}
                      onChange={e => setCustomColorHex(e.target.value)}
                      className="w-10 h-9 p-0 border rounded-lg cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => { addProductColor({ name: customColorName, hex: customColorHex }); setCustomColorName(''); }}
                      className="bg-slate-900 hover:bg-orange-500 text-white font-bold px-3 py-2 rounded-lg cursor-pointer"
                    >
                      Agregar color
                    </button>
                  </div>
                  {productForm.colors.some(x => typeof x.stock === 'number') && (
                    <p className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                      Total en colores: {productForm.colors.reduce((s, x) => s + (typeof x.stock === 'number' ? x.stock : 0), 0)} piezas
                      {Number(productForm.stock) !== productForm.colors.reduce((s, x) => s + (typeof x.stock === 'number' ? x.stock : 0), 0) && (
                        <span className="font-medium text-slate-500"> (Stock general: {Number(productForm.stock) || 0})</span>
                      )}
                    </p>
                  )}
                  {productForm.colors.length > 0 && (
                    <div className="space-y-2">
                      {productForm.colors.map(c => {
                        const setColorImage = (url?: string) =>
                          setProductForm(prev => ({
                            ...prev,
                            colors: prev.colors.map(x => (x.name === c.name ? { ...x, image: url } : x)),
                          }));
                        const gallery = productForm.images.filter(i => i.trim() !== '' && !isVideoSource(i));
                        return (
                          <div key={c.name} className="bg-slate-50 border border-slate-200 rounded-xl p-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="w-9 h-9 rounded-lg border border-slate-300 overflow-hidden flex-shrink-0" style={{ backgroundColor: c.hex }}>
                                {c.image && <img src={c.image} alt={c.name} className="w-full h-full object-cover" />}
                              </span>
                              <span className="font-bold text-slate-700 flex-1 truncate">{c.name}</span>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                inputMode="numeric"
                                placeholder="Stock"
                                aria-label={`Cantidad / Stock de ${c.name}`}
                                title="Cantidad / Stock"
                                value={typeof c.stock === 'number' ? c.stock : ''}
                                readOnly={formSizes.length > 0 && !!c.sizeStock}
                                onChange={(e) => {
                                  if (formSizes.length > 0 && c.sizeStock) return;
                                  const raw = e.target.value;
                                  const n = raw === '' ? undefined : Math.max(0, Math.floor(Number(raw)) || 0);
                                  setProductForm(prev => ({
                                    ...prev,
                                    colors: prev.colors.map(x => (x.name === c.name ? { ...x, stock: n } : x)),
                                  }));
                                }}
                                className="w-20 px-2 py-1 border border-slate-300 rounded-lg text-center font-bold text-slate-700 focus:outline-none focus:border-orange-500"
                              />
                              <label className="cursor-pointer bg-slate-900 hover:bg-orange-500 text-white font-bold px-2 py-1 rounded-lg whitespace-nowrap">
                                {c.image ? 'Cambiar foto' : 'Subir foto'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    handleMediaUpload(e, setColorImage, true);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {gallery.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setColorGalleryFor(prev => (prev === c.name ? null : c.name))}
                                  className="border border-slate-300 hover:border-orange-500 text-slate-700 font-bold px-2 py-1 rounded-lg cursor-pointer whitespace-nowrap"
                                >
                                  De galería
                                </button>
                              )}
                              {c.image && (
                                <button
                                  type="button"
                                  onClick={() => setColorImage(undefined)}
                                  className="text-red-600 hover:bg-red-50 font-bold px-2 py-1 rounded-lg cursor-pointer whitespace-nowrap"
                                >
                                  Quitar foto
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Quitar ${c.name}`}
                                onClick={() => setProductForm(prev => ({ ...prev, colors: prev.colors.filter(x => x.name !== c.name) }))}
                                className="w-6 h-6 rounded-full hover:bg-red-100 hover:text-red-600 cursor-pointer"
                              >
                                ×
                              </button>
                            </div>
                            {formSizes.length > 0 && (
                              <div className="mt-2 pt-2 border-t border-slate-200">
                                <p className="font-bold text-slate-500 uppercase text-[10px] mb-1">
                                  Stock por talla · Total {c.name}: {formSizes.reduce((acc, sz) => acc + (Number(c.sizeStock?.[sz]) || 0), 0)} piezas
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {formSizes.map(sz => (
                                    <label key={sz} className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                                      <span className="font-black text-slate-700 text-[11px]">{sz}</span>
                                      <input
                                        type="number"
                                        min={0}
                                        step={1}
                                        inputMode="numeric"
                                        aria-label={`Stock de ${c.name} talla ${sz}`}
                                        value={typeof c.sizeStock?.[sz] === 'number' ? c.sizeStock[sz] : ''}
                                        placeholder="0"
                                        onChange={(e) => {
                                          const n = Math.max(0, Math.floor(Number(e.target.value)) || 0);
                                          setProductForm(prev => ({
                                            ...prev,
                                            colors: prev.colors.map(x => {
                                              if (x.name !== c.name) return x;
                                              const ss: Record<string, number> = {};
                                              formSizes.forEach(z => { ss[z] = z === sz ? n : Math.max(0, Number(x.sizeStock?.[z]) || 0); });
                                              return { ...x, sizeStock: ss, stock: Object.values(ss).reduce((t, v) => t + v, 0) };
                                            }),
                                          }));
                                        }}
                                        className="w-14 px-1 py-0.5 border border-slate-300 rounded text-center font-bold text-slate-700 focus:outline-none focus:border-orange-500"
                                      />
                                    </label>
                                  ))}
                                </div>
                              </div>
                            )}
                            {colorGalleryFor === c.name && (
                              <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
                                {gallery.map(g => (
                                  <button
                                    key={g}
                                    type="button"
                                    onClick={() => { setColorImage(g); setColorGalleryFor(null); }}
                                    className={`w-14 h-14 rounded-lg overflow-hidden border-2 flex-shrink-0 cursor-pointer ${c.image === g ? 'border-orange-500' : 'border-slate-200 hover:border-orange-300'}`}
                                  >
                                    <img src={g} alt="Galería" className="w-full h-full object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Descripción</label>
                  <textarea
                    id="product-description"
                    rows={4}
                    value={productForm.description}
                    onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-medium"
                  />
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <label className="cursor-pointer bg-slate-900 hover:bg-orange-500 text-white font-bold px-3 py-1.5 rounded-lg transition-colors">
                      Insertar imagen en descripción
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          handleMediaUpload(e, insertImageInDescription, true);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const url = window.prompt('Pega la URL de la imagen (https://...)')?.trim();
                        if (url && /^https?:\/\//.test(url)) insertImageInDescription(url);
                      }}
                      className="border border-slate-300 hover:border-orange-500 text-slate-700 font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Pegar URL
                    </button>
                    <span className="text-[10px] text-slate-400">Se inserta como ![imagen](url) en su propia línea.</span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-2">Multimedia (Hasta 4)</label>
                  <div className="grid grid-cols-2 gap-3">
                    {[0, 1, 2, 3].map((index) => {
                      const media = productForm.images[index];
                      const isVideo = isVideoSource(media);
                      return (
                        <div key={index} className="border border-dashed border-slate-300 p-2 rounded-xl text-center relative bg-slate-50">
                          {media ? (
                            <div className="relative h-24 w-full rounded-lg overflow-hidden bg-slate-900 flex items-center justify-center">
                              {isVideo ? <video src={media} className="h-full w-full object-cover" muted autoPlay loop /> : <img src={media} alt="Preview" className="h-full w-full object-cover" />}
                              <button type="button" onClick={() => { const updated = [...productForm.images]; updated[index] = ''; setProductForm({ ...productForm, images: updated }); }} className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 text-xs z-10 cursor-pointer"><X className="w-3 h-3"/></button>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center h-24 space-y-1">
                              <label className="cursor-pointer flex flex-col items-center">
                                <div className="flex items-center gap-1 text-slate-400"><ImageIcon size={16} /><Video size={16} /></div>
                                <span className="text-[10px] text-slate-500 font-semibold mt-1">Foto o video</span>
                                <input type="file" accept="image/*,video/mp4" className="hidden" onChange={(e) => handleMediaUpload(e, (url) => { const updated = [...productForm.images]; updated[index] = url; setProductForm({ ...productForm, images: updated }); }, true)} />
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-2">Las fotos se convierten a WebP (máx 1200px). Videos MP4: sin recompresión, máximo 15 MB.</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-500 uppercase mb-1">Video por enlace (opcional)</label>
                  <input
                    type="url"
                    placeholder="YouTube, Shorts, TikTok, Instagram o URL directa .mp4"
                    value={productForm.demoVideo}
                    onChange={e => setProductForm({ ...productForm, demoVideo: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-medium"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">No usa almacenamiento de Supabase. Se muestra en la página del producto.</p>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={openPreview}
                    className="px-4 py-3 bg-slate-900 hover:bg-slate-700 text-white font-black rounded-xl transition-colors cursor-pointer"
                  >
                    Vista Previa
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3 bg-orange-500 hover:bg-orange-600 text-white font-black rounded-xl transition-colors cursor-pointer"
                  >
                    {editingProductId ? 'Actualizar Producto' : 'Guardar Producto'}
                  </button>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={() => {
                        cleanupOrphans(products, products);
                        setEditingProductId(null);
                        setColorGalleryFor(null);
                        setProductForm({
                          title: '', price: '', originalPrice: '', divisaPrice: '', cost: '', stock: '',
                          category: 'Hogar', affiliateCommission: '10', description: '',
                          features: '', benefits: '', badge: '', adCopy: '', driveUrl: '', isBestSeller: false, images: ['', '', '', ''], colors: [], sizes: '', demoVideo: '',
                        });
                      }}
                      className="px-3 bg-slate-200 text-slate-700 font-bold rounded-xl cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="lg:col-span-8 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <h3 className="text-base font-black text-slate-900">Control de Existencias ({products.length})</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-[10px] uppercase font-black text-slate-500">
                    <tr>
                      <th className="p-3">Producto</th>
                      <th className="p-3">Categoría</th>
                      <th className="p-3">Precio</th>
                      <th className="p-3">Stock</th>
                      <th className="p-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map(p => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-800 max-w-[180px] truncate">{p.title}</td>
                        <td className="p-3 text-slate-500">{p.category}</td>
                        <td className="p-3 font-black text-slate-900">${p.price.toFixed(2)}</td>
                        <td className="p-3">{p.stock} unid.</td>
                        <td className="p-3 text-right space-x-1 whitespace-nowrap">
                          <button onClick={() => handleEditProduct(p)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"><Pencil className="w-4 h-4" /></button>
                          <button onClick={() => handleDeleteProduct(p.id)} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB AFILIADOS */}
        {activeTab === 'afiliados' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-black text-slate-900">Programa de Afiliados</h2>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-[10px] font-black uppercase text-slate-500">
                  <tr>
                    <th className="p-4">Embajador / Código</th>
                    <th className="p-4">Órdenes</th>
                    <th className="p-4">Volumen</th>
                    <th className="p-4">Comisión Pendiente</th>
                    <th className="p-4 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {affiliateStats.map(af => (
                    <tr key={af.codigo} className="hover:bg-slate-50">
                      <td className="p-4 font-black">{af.nombre} ({af.codigo})</td>
                      <td className="p-4">{af.totalOrdenes} pedidos</td>
                      <td className="p-4 font-black">${af.totalVendido.toFixed(2)}</td>
                      <td className="p-4 font-black text-emerald-600">${af.comisionDisponible.toFixed(2)}</td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => handleMarcarPagadoAfiliado(af.codigo, af.comisionAcumulada)}
                          disabled={af.comisionDisponible <= 0}
                          className="px-3 py-1.5 bg-slate-900 hover:bg-orange-500 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                        >
                          Liquidar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB CRM */}
        {activeTab === 'crm' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-black text-slate-900">Directorio CRM</h2>
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-[10px] font-black uppercase text-slate-500">
                  <tr>
                    <th className="p-4">Cliente</th>
                    <th className="p-4">Cédula</th>
                    <th className="p-4">Teléfono</th>
                    <th className="p-4">Total Comprado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {crmCustomers.map(cl => (
                    <tr key={cl.cedula} className="hover:bg-slate-50">
                      <td className="p-4 font-black">{cl.nombre}</td>
                      <td className="p-4 text-slate-500">{cl.cedula}</td>
                      <td className="p-4">{cl.telefono}</td>
                      <td className="p-4 font-black">${cl.totalSpent.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB FINANZAS */}
        {activeTab === 'finanzas' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-black text-slate-900">Finanzas</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div className="bg-white p-6 rounded-3xl border shadow-xs">
                <span className="text-xs font-bold text-slate-400 uppercase">Facturación Bruta</span>
                <p className="text-3xl font-black text-slate-900 mt-2">${totalVentasConfirmadas.toFixed(2)}</p>
              </div>
              <div className="bg-white p-6 rounded-3xl border shadow-xs">
                <span className="text-xs font-bold text-slate-400 uppercase">Costo Mercancía</span>
                <p className="text-3xl font-black text-slate-700 mt-2">${totalCostoMercancia.toFixed(2)}</p>
              </div>
              <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white p-6 rounded-3xl shadow-lg">
                <span className="text-xs font-bold text-orange-400 uppercase">Utilidad Neta</span>
                <p className="text-3xl font-black mt-2 text-emerald-400">${utilidadNetaEstimada.toFixed(2)}</p>
              </div>
            </div>
          </div>
        )}

        {/* MODAL VISTA PREVIA DE PRODUCTO */}
        {showPreview && (
          <ProductPreviewModal
            data={{
              title: productForm.title,
              price: Number(productForm.price) || 0,
              originalPrice: productForm.originalPrice ? Number(productForm.originalPrice) : undefined,
              stock: productForm.colors.length > 0
                ? productForm.colors.reduce((s, x) => s + (typeof x.stock === 'number' ? x.stock : 0), 0)
                : Number(productForm.stock) || 0,
              category: productForm.category,
              description: productForm.description,
              features: productForm.features.split('\n').map(f => f.trim()).filter(Boolean),
              benefits: productForm.benefits.split('\n').map(b => b.trim()).filter(Boolean),
              badge: productForm.badge || undefined,
              images: productForm.images.filter(i => i.trim() !== ''),
              colors: productForm.colors,
            }}
            tasaBcv={tasaBcv}
            isEditing={!!editingProductId}
            onClose={() => setShowPreview(false)}
            onConfirm={async () => {
              setShowPreview(false);
              await handleSaveProduct();
            }}
          />
        )}

        {/* MODAL GESTIONAR CATEGORÍAS */}
        {showCatModal && (
          <div className="fixed inset-0 z-[200] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl w-full max-w-md max-h-[85vh] flex flex-col shadow-2xl">
              <div className="flex items-center justify-between p-5 border-b">
                <h3 className="text-base font-black text-slate-900">Gestionar Categorías</h3>
                <button type="button" onClick={() => { setShowCatModal(false); setEditingCat(null); }} className="p-2 rounded-full hover:bg-slate-100 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4 overflow-y-auto text-xs">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={e => setNewCatName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCategory(); } }}
                    placeholder='Nueva categoría (ej. "Calzado")'
                    className="flex-1 px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                  <button type="button" onClick={handleAddCategory} className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-black rounded-xl cursor-pointer">
                    Crear
                  </button>
                </div>
                <ul className="space-y-2">
                  {categories.map(c => {
                    const count = products.filter(p => p.category === c).length;
                    const isEditingThis = editingCat?.old === c;
                    return (
                      <li key={c} className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl border">
                        {isEditingThis ? (
                          <>
                            <input
                              type="text"
                              autoFocus
                              value={editingCat.name}
                              onChange={e => setEditingCat({ old: c, name: e.target.value })}
                              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleRenameCategory(); } }}
                              className="flex-1 px-2 py-1 border rounded-lg font-semibold bg-white"
                            />
                            <button type="button" onClick={handleRenameCategory} className="px-2 py-1 bg-slate-900 text-white font-bold rounded-lg cursor-pointer">OK</button>
                            <button type="button" onClick={() => setEditingCat(null)} className="px-2 py-1 text-slate-500 font-bold cursor-pointer">×</button>
                          </>
                        ) : (
                          <>
                            <span className="flex-1 font-bold text-slate-800">{c}</span>
                            <span className="text-[10px] text-slate-400">{count} prod.</span>
                            <button type="button" onClick={() => setEditingCat({ old: c, name: c })} className="p-1.5 text-blue-600 hover:bg-blue-100 rounded-lg cursor-pointer" title="Editar nombre">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={count > 0}
                              onClick={() => handleDeleteCategory(c)}
                              title={count > 0 ? 'Tiene productos asignados' : 'Eliminar'}
                              className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] text-slate-500">Solo se pueden eliminar categorías sin productos. Al renombrar, los productos se actualizan automáticamente.</p>
              </div>
            </div>
          </div>
        )}

        {/* TAB AJUSTES */}
        {activeTab === 'ajustes' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-black text-slate-900">Ajustes Generales de la Tienda</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const lista = storeSettings.whatsappNumbers
                  .map(w => ({ ...w, numero: w.numero.replace(/\D/g, '') }))
                  .filter(w => w.numero);
                if (lista.length === 0) {
                  notify('Agrega al menos un número de WhatsApp');
                  return;
                }
                const principal = lista.find(w => w.es_principal_admin && w.activo) || lista.find(w => w.activo) || lista[0];
                const listaFinal = lista.map(w => ({ ...w, es_principal_admin: w.id === principal.id }));
                // whatsappNumber se mantiene sincronizado con el principal para compatibilidad (checkout, footer)
                const cfgFinal = { ...storeSettings, whatsappNumbers: listaFinal, whatsappNumber: principal.numero };
                setStoreSettings(cfgFinal);
                await syncStoreKey('store_site_config', cfgFinal);
                await syncStoreKey('store_policies', policiesForm);
                notify('Ajustes de tienda y políticas guardados con éxito');
              }}
              className="space-y-8"
            >
              {/* Bloque 1: Contacto y Marca */}
              <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <h3 className="text-base font-black text-slate-900">1. Datos de Contacto y Tienda</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">Nombre Comercial de la Tienda</label>
                    <input
                      type="text"
                      required
                      value={storeSettings.storeName}
                      onChange={e => setStoreSettings({ ...storeSettings, storeName: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">WhatsApp principal (se edita en la sección 1.1)</label>
                    <input
                      type="text"
                      readOnly
                      value={(storeSettings.whatsappNumbers.find(w => w.es_principal_admin) || storeSettings.whatsappNumbers[0])?.numero || storeSettings.whatsappNumber}
                      className="w-full px-4 py-2.5 bg-slate-100 border rounded-xl font-semibold text-slate-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">Correo Electrónico de Contacto</label>
                    <input
                      type="email"
                      required
                      value={storeSettings.email}
                      onChange={e => setStoreSettings({ ...storeSettings, email: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">Ubicación / Ciudad</label>
                    <input
                      type="text"
                      required
                      value={storeSettings.location}
                      onChange={e => setStoreSettings({ ...storeSettings, location: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Bloque 1.1: Números de WhatsApp y Relevancia */}
              <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-base font-black text-slate-900">1.1 Números de WhatsApp y Relevancia</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setStoreSettings({
                        ...storeSettings,
                        whatsappNumbers: [
                          ...storeSettings.whatsappNumbers,
                          { id: `wa-${Date.now()}`, numero: '', etiqueta: '', relevancia: '', activo: true, es_principal_admin: false },
                        ],
                      })
                    }
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-700"
                  >
                    + Agregar número
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  El número marcado como principal de Administración es al que redirigen el checkout y los botones de contacto humano.
                </p>
                <div className="space-y-3">
                  {storeSettings.whatsappNumbers.map((w, idx) => {
                    const actualizar = (patch: Partial<WhatsAppEntry>) =>
                      setStoreSettings({
                        ...storeSettings,
                        whatsappNumbers: storeSettings.whatsappNumbers.map((x, i) => (i === idx ? { ...x, ...patch } : x)),
                      });
                    return (
                      <div key={w.id} className={`p-4 rounded-2xl border text-xs space-y-3 ${w.activo ? 'bg-slate-50' : 'bg-slate-100 opacity-70'}`}>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold uppercase text-slate-500 mb-1">Número (formato internacional, ej. 58424...)</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={w.numero}
                              onChange={e => actualizar({ numero: e.target.value.replace(/\D/g, '') })}
                              className="w-full px-4 py-2.5 bg-white border rounded-xl font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block font-bold uppercase text-slate-500 mb-1">Etiqueta visible</label>
                            <input
                              type="text"
                              value={w.etiqueta}
                              onChange={e => actualizar({ etiqueta: e.target.value })}
                              placeholder="Oficina / Administración, Bot María, Ventas al Mayor"
                              className="w-full px-4 py-2.5 bg-white border rounded-xl font-semibold"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block font-bold uppercase text-slate-500 mb-1">Relevancia (para qué sirve / a dónde llega el cliente)</label>
                          <textarea
                            rows={2}
                            value={w.relevancia}
                            onChange={e => actualizar({ relevancia: e.target.value })}
                            className="w-full px-4 py-2.5 bg-white border rounded-xl font-semibold"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                          <label className="flex items-center gap-2 font-bold text-slate-700">
                            <input
                              type="radio"
                              name="wa-principal"
                              checked={w.es_principal_admin}
                              onChange={() =>
                                setStoreSettings({
                                  ...storeSettings,
                                  whatsappNumbers: storeSettings.whatsappNumbers.map((x, i) => ({
                                    ...x,
                                    es_principal_admin: i === idx,
                                    activo: i === idx ? true : x.activo,
                                  })),
                                })
                              }
                            />
                            Principal de Administración
                          </label>
                          <label className="flex items-center gap-2 font-bold text-slate-700">
                            <input
                              type="checkbox"
                              checked={w.activo}
                              disabled={w.es_principal_admin}
                              onChange={e => actualizar({ activo: e.target.checked })}
                            />
                            Activo
                          </label>
                          <button
                            type="button"
                            disabled={storeSettings.whatsappNumbers.length <= 1 || w.es_principal_admin}
                            onClick={() =>
                              setStoreSettings({
                                ...storeSettings,
                                whatsappNumbers: storeSettings.whatsappNumbers.filter((_, i) => i !== idx),
                              })
                            }
                            className="ml-auto px-3 py-1.5 text-red-600 font-bold border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Eliminar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bloque 2: Políticas de Envío */}
              <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <h3 className="text-base font-black text-slate-900">2. Envíos y Despacho</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">Monto Mínimo para Envío Gratis ($)</label>
                    <input
                      type="number"
                      step="1"
                      required
                      value={storeSettings.freeShippingThreshold}
                      onChange={e => setStoreSettings({ ...storeSettings, freeShippingThreshold: Number(e.target.value) })}
                      className="w-full px-4 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-slate-500 mb-1">Empresas de Envío (separadas por coma)</label>
                    <input
                      type="text"
                      required
                      value={storeSettings.shippingCompanies}
                      onChange={e => setStoreSettings({ ...storeSettings, shippingCompanies: e.target.value })}
                      className="w-full px-4 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Bloque 3: Datos Bancarios */}
              <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-6">
                <h3 className="text-base font-black text-slate-900">3. Datos Bancarios y Formas de Pago</h3>

                {/* Pago Móvil */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
                  <h4 className="text-xs font-black uppercase text-orange-600">Pago Móvil</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Banco y Código</label>
                      <input
                        type="text"
                        value={storeSettings.pagoMovilBanco}
                        onChange={e => setStoreSettings({ ...storeSettings, pagoMovilBanco: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Teléfono</label>
                      <input
                        type="text"
                        value={storeSettings.pagoMovilTelefono}
                        onChange={e => setStoreSettings({ ...storeSettings, pagoMovilTelefono: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Cédula / RIF</label>
                      <input
                        type="text"
                        value={storeSettings.pagoMovilCedula}
                        onChange={e => setStoreSettings({ ...storeSettings, pagoMovilCedula: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-200">
                    <label className="block font-bold uppercase text-slate-400 text-[10px] mb-2">Código QR de Pago Móvil</label>
                    <div className="flex items-center gap-4">
                      <div className="w-32 h-32 shrink-0 bg-white border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center overflow-hidden">
                        {storeSettings.pago_movil_qr_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={storeSettings.pago_movil_qr_url} alt="QR Pago Móvil" className="w-full h-full object-contain p-1" />
                        ) : (
                          <span className="text-[10px] text-slate-300 font-bold uppercase text-center px-2">Sin QR</span>
                        )}
                      </div>
                      <div className="flex flex-col gap-2 text-xs">
                        <label className="px-4 py-2 bg-slate-900 text-white rounded-xl font-bold cursor-pointer text-center hover:bg-slate-700">
                          {storeSettings.pago_movil_qr_url ? 'Reemplazar imagen' : 'Subir imagen'}
                          <input
                            type="file"
                            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={e => handleMediaUpload(e, url => setStoreSettings(prev => ({ ...prev, pago_movil_qr_url: url })))}
                          />
                        </label>
                        {storeSettings.pago_movil_qr_url && (
                          <button
                            type="button"
                            onClick={() => setStoreSettings(prev => ({ ...prev, pago_movil_qr_url: '' }))}
                            className="px-4 py-2 bg-red-50 text-red-600 rounded-xl font-bold hover:bg-red-100"
                          >
                            Quitar QR
                          </button>
                        )}
                        <p className="text-[10px] text-slate-400">PNG, JPG o WEBP. Recuerda pulsar «Guardar» para aplicar.</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Transferencia */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
                  <h4 className="text-xs font-black uppercase text-orange-600">Transferencia Bancaria</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Banco</label>
                      <input
                        type="text"
                        value={storeSettings.transfBanco}
                        onChange={e => setStoreSettings({ ...storeSettings, transfBanco: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Número de Cuenta</label>
                      <input
                        type="text"
                        value={storeSettings.transfCuenta}
                        onChange={e => setStoreSettings({ ...storeSettings, transfCuenta: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Titular</label>
                      <input
                        type="text"
                        value={storeSettings.transfTitular}
                        onChange={e => setStoreSettings({ ...storeSettings, transfTitular: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">RIF</label>
                      <input
                        type="text"
                        value={storeSettings.transfRif}
                        onChange={e => setStoreSettings({ ...storeSettings, transfRif: e.target.value })}
                        className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                      />
                    </div>
                  </div>
                </div>

                {/* Zelle y Binance */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
                    <h4 className="text-xs font-black uppercase text-orange-600">Zelle</h4>
                    <div className="space-y-2 text-xs">
                      <div>
                        <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Correo Zelle</label>
                        <input
                          type="email"
                          value={storeSettings.zelleEmail}
                          onChange={e => setStoreSettings({ ...storeSettings, zelleEmail: e.target.value })}
                          className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Titular de Cuenta</label>
                        <input
                          type="text"
                          value={storeSettings.zelleTitular}
                          onChange={e => setStoreSettings({ ...storeSettings, zelleTitular: e.target.value })}
                          className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
                    <h4 className="text-xs font-black uppercase text-orange-600">Binance Pay</h4>
                    <div className="space-y-2 text-xs">
                      <div>
                        <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Binance Pay ID (Números)</label>
                        <input
                          type="text"
                          value={storeSettings.binancePayId}
                          onChange={e => setStoreSettings({ ...storeSettings, binancePayId: e.target.value })}
                          placeholder="Ej. 123456789"
                          className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold uppercase text-slate-400 text-[10px] mb-1">Correo Binance</label>
                        <input
                          type="email"
                          value={storeSettings.binanceEmail}
                          onChange={e => setStoreSettings({ ...storeSettings, binanceEmail: e.target.value })}
                          placeholder="tu-correo-binance@email.com"
                          className="w-full px-3 py-2 bg-white border rounded-xl font-semibold"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bloque 4: Políticas, Términos y Condiciones */}
              <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-6">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <h3 className="text-base font-black text-slate-900">4. Políticas, Envíos y Términos Legales</h3>
                    <p className="text-xs text-slate-500">Estos textos se muestran en las tarjetas interactivas y en el modal emergente de la tienda.</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await syncStoreKey('store_policies', policiesForm);
                      notify('¡Políticas guardadas en Supabase con éxito!');
                    }}
                    className="px-4 py-2 bg-slate-900 hover:bg-orange-500 text-white font-black text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Guardar Solo Políticas
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                  {/* 1. Envíos y Entregas */}
                  <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <label className="block font-black uppercase text-slate-700">1. Envíos y Entregas</label>
                    <input
                      type="text"
                      value={policiesForm.shipping.badge}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        shipping: { ...policiesForm.shipping, badge: e.target.value }
                      })}
                      placeholder="Subtítulo corto en la tarjeta"
                      className="w-full px-3 py-2 bg-white border rounded-xl font-bold mb-2"
                    />
                    <textarea
                      rows={6}
                      value={policiesForm.shipping.content}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        shipping: { ...policiesForm.shipping, content: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-medium leading-relaxed"
                    />
                  </div>

                  {/* 2. Cambios y Reembolsos */}
                  <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <label className="block font-black uppercase text-slate-700">2. Cambios y Reembolsos (Garantía)</label>
                    <input
                      type="text"
                      value={policiesForm.warranty.badge}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        warranty: { ...policiesForm.warranty, badge: e.target.value }
                      })}
                      placeholder="Subtítulo corto en la tarjeta"
                      className="w-full px-3 py-2 bg-white border rounded-xl font-bold mb-2"
                    />
                    <textarea
                      rows={6}
                      value={policiesForm.warranty.content}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        warranty: { ...policiesForm.warranty, content: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-medium leading-relaxed"
                    />
                  </div>

                  {/* 3. Términos del Servicio */}
                  <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <label className="block font-black uppercase text-slate-700">3. Términos del Servicio</label>
                    <input
                      type="text"
                      value={policiesForm.terms.badge}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        terms: { ...policiesForm.terms, badge: e.target.value }
                      })}
                      placeholder="Subtítulo corto en la tarjeta"
                      className="w-full px-3 py-2 bg-white border rounded-xl font-bold mb-2"
                    />
                    <textarea
                      rows={6}
                      value={policiesForm.terms.content}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        terms: { ...policiesForm.terms, content: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-medium leading-relaxed"
                    />
                  </div>

                  {/* 4. Política de Privacidad */}
                  <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <label className="block font-black uppercase text-slate-700">4. Política de Privacidad</label>
                    <input
                      type="text"
                      value={policiesForm.privacy.badge}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        privacy: { ...policiesForm.privacy, badge: e.target.value }
                      })}
                      placeholder="Subtítulo corto en la tarjeta"
                      className="w-full px-3 py-2 bg-white border rounded-xl font-bold mb-2"
                    />
                    <textarea
                      rows={6}
                      value={policiesForm.privacy.content}
                      onChange={e => setPoliciesForm({
                        ...policiesForm,
                        privacy: { ...policiesForm.privacy, content: e.target.value }
                      })}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-medium leading-relaxed"
                    />
                  </div>
                </div>
              </div>

              <button type="submit" className="px-8 py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl shadow-md cursor-pointer transition-colors">
                Guardar Todos los Ajustes
              </button>
            </form>
          </div>
        )}
      </main>
      <SofiaAdminWidget />
    </div>
  );
}
