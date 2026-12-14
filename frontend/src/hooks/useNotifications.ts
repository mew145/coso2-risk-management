import { api } from '@lib/api';
import { connectSocket, getSocket } from '@lib/socket';
import { useNotificationStore } from '@stores/notificationStore';
import { useEffect } from 'react';
import type { ApiResponse, Notification } from '../types/index.js';

export function useNotifications() {
  const { setNotifications, addNotification } = useNotificationStore();

  useEffect(() => {
    let cancelled = false;

    // Ensure socket connected (handles page refresh after login)
    const socket = getSocket();
    if (!socket.connected) connectSocket();

    api
      .get<ApiResponse<{ notifications: Notification[]; unreadCount: number }>>(
        '/notifications?limit=50',
      )
      .then(({ data }) => {
        if (!cancelled && data.success && data.data) {
          setNotifications(data.data.notifications);
        }
      })
      .catch(() => {});

    const handleNew = (notif: Notification) => {
      addNotification(notif);
    };

    socket.on('notification:new', handleNew);

    return () => {
      cancelled = true;
      socket.off('notification:new', handleNew);
    };
  }, [setNotifications, addNotification]);
}
