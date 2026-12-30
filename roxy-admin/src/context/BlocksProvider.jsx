import { useCallback, useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { useAuth } from './authContext';
import { BlocksContext } from './blocksContext';
import {
  UNASSIGNED_BLOCK_CODE,
  UNASSIGNED_BLOCK_LABEL,
  normalizeBlockCode,
} from '../constants/blocks';

function sortBlocks(list) {
  return [...list].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.code || '').localeCompare(String(b.code || ''));
  });
}

function extractBlocksError(err) {
  return (
    err?.response?.data?.message ||
    (err?.response
      ? 'Không thể tải danh sách khối.'
      : 'Không thể kết nối đến máy chủ để tải danh sách khối.')
  );
}

export default function BlocksProvider({ children }) {
  const { user } = useAuth();
  const [blocks, setBlocks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchBlocks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axiosClient.get('/blocks', {
        params: { activeOnly: false },
      });
      const sorted = sortBlocks(Array.isArray(res.data) ? res.data : []);
      setBlocks(sorted);
      return sorted;
    } catch (err) {
      setError(extractBlocksError(err));
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    let ignore = false;
    axiosClient
      .get('/blocks', { params: { activeOnly: false } })
      .then((res) => {
        if (ignore) return;
        const sorted = sortBlocks(Array.isArray(res.data) ? res.data : []);
        setBlocks(sorted);
        setError('');
      })
      .catch((err) => {
        if (ignore) return;
        setError(extractBlocksError(err));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [user]);

  const effectiveBlocks = useMemo(() => (user ? blocks : []), [user, blocks]);
  const effectiveLoading = user ? loading : false;
  const effectiveError = user ? error : '';

  const blockMap = useMemo(() => {
    const map = new Map();
    for (const b of effectiveBlocks) {
      const code = normalizeBlockCode(b?.code);
      if (code) {
        map.set(code, b);
      }
    }
    return map;
  }, [effectiveBlocks]);

  const activeBlocks = useMemo(
    () => effectiveBlocks.filter((b) => b.isActive !== false),
    [effectiveBlocks]
  );

  const getBlockName = useCallback(
    (blockCode, fallbackName) => {
      const code = normalizeBlockCode(blockCode);
      if (!code) return '';
      const found = blockMap.get(code);
      if (found?.name) return String(found.name).trim();
      return fallbackName ? String(fallbackName).trim() : '';
    },
    [blockMap]
  );

  const getBlockLabel = useCallback(
    (blockCode, fallbackName) => {
      const code = normalizeBlockCode(blockCode);
      if (!code) return UNASSIGNED_BLOCK_LABEL;
      const name = getBlockName(code, fallbackName);
      return name ? `${code} — ${name}` : code;
    },
    [getBlockName]
  );

  const isBlockActive = useCallback(
    (blockCode) => {
      const code = normalizeBlockCode(blockCode);
      if (!code) return false;
      const found = blockMap.get(code);
      return Boolean(found && found.isActive !== false);
    },
    [blockMap]
  );

  const getBlockSelectOptions = useCallback(
    (currentBlockCode, fallbackName) => {
      const options = [
        { value: '', label: UNASSIGNED_BLOCK_LABEL },
        ...activeBlocks.map((b) => ({
          value: b.code,
          label: `${b.code} — ${b.name}`,
        })),
      ];

      const currentCode = normalizeBlockCode(currentBlockCode);
      if (currentCode && !activeBlocks.some((b) => normalizeBlockCode(b.code) === currentCode)) {
        const name = getBlockName(currentCode, fallbackName);
        options.push({
          value: currentCode,
          label: name ? `${currentCode} — ${name} (Đã ẩn)` : `${currentCode} (Đã ẩn)`,
        });
      }

      return options;
    },
    [activeBlocks, getBlockName]
  );

  const getBlockFilterOptions = useCallback(() => {
    return [
      { value: '', label: 'Tất cả khối' },
      ...effectiveBlocks.map((b) => ({
        value: b.code,
        label: b.isActive !== false ? `${b.code} — ${b.name}` : `${b.code} — ${b.name} (Đã ẩn)`,
      })),
      { value: UNASSIGNED_BLOCK_CODE, label: UNASSIGNED_BLOCK_LABEL },
    ];
  }, [effectiveBlocks]);

  const value = useMemo(
    () => ({
      blocks: effectiveBlocks,
      activeBlocks,
      blockMap,
      loading: effectiveLoading,
      error: effectiveError,
      refreshBlocks: fetchBlocks,
      getBlockName,
      getBlockLabel,
      isBlockActive,
      getBlockSelectOptions,
      getBlockFilterOptions,
    }),
    [
      effectiveBlocks,
      activeBlocks,
      blockMap,
      effectiveLoading,
      effectiveError,
      fetchBlocks,
      getBlockName,
      getBlockLabel,
      isBlockActive,
      getBlockSelectOptions,
      getBlockFilterOptions,
    ]
  );

  return <BlocksContext.Provider value={value}>{children}</BlocksContext.Provider>;
}
