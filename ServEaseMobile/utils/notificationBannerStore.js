import { create } from 'zustand';

const MAX_REMEMBERED_DELIVERY_IDS = 50;
let seenDeliveryIds = [];
let keyCounter = 0;

export const useNotificationBannerStore = create((set) => ({
  current: null,

  receivedTick: 0,

  showNotification: (notification) => {
    if (!notification) return;

    // The database ID is still needed for marking the notification as read.
    const id = notification.id != null ? String(notification.id) : null;
    const deliveryId = notification.deliveryId != null ? String(notification.deliveryId) : null;
    if (deliveryId) {
      if (seenDeliveryIds.includes(deliveryId)) return;
      seenDeliveryIds = [...seenDeliveryIds, deliveryId].slice(-MAX_REMEMBERED_DELIVERY_IDS);
    }

    keyCounter += 1;
    set((state) => ({
      current: {
        ...notification,
        id,
        deliveryId,
        key: keyCounter,
        createdAt: notification.createdAt || Date.now(),
      },
      receivedTick: state.receivedTick + 1,
    }));
  },
  dismissNotification: (key) =>
    set((state) =>
      key == null || state.current?.key === key ? { current: null } : state
    ),
  refreshNotifications: () =>
    set((state) => ({ receivedTick: state.receivedTick + 1 })),
}));