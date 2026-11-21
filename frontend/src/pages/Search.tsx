import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, Flex, Text } from "@radix-ui/themes";
import { api, SearchHit } from "../api";
import { Empty, Loading, Notice, PageHeader, Tag } from "../components/ui";
import { sourceLabel, useLookups } from "../lookups";

// Results for the global search bar in App.tsx. The query lives in the URL
// (?q=), so results are linkable and back/forward work.
export default function Search() {
  const [params] = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const { domainName, companyName } = useLookups();
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    if (q.length < 2) { setHits([]); return; }
    let stale = false; // a slower earlier query must not overwrite a newer one
    setHits(null);
    api<{ data: SearchHit[] }>(`/search/?q=${encodeURIComponent(q)}`)
      .then((r) => { if (!stale) setHits(r.data); })
      .catch((err) => { if (!stale) { setError(err.message); setHits([]); } });
    return () => { stale = true; };
  }, [q]);

  return (
    <>
      <PageHeader title="Search" />
      <Notice error={error} />
      {hits === null ? <Loading /> : q.length === 0 ? (
        <Empty>Type a topic or a full question to search.</Empty>
      ) : q.length < 2 ? (
        <Empty>Search needs at least 2 characters.</Empty>
      ) : hits.length === 0 && !error ? (
        <Empty>No questions match “{q}”.</Empty>
      ) : hits.map((h) => (
        <Card size="2" key={`${h.source}-${h.id}`} mb="3">
          <Flex gap="2" align="center" wrap="wrap" mb="2">
            <Tag>{sourceLabel(h.source)}</Tag>
            <Tag>{domainName(h.domain_id)}</Tag>
            {h.company_id && <Tag>{companyName(h.company_id)}</Tag>}
            <Tag value={h.difficulty} />
            <Tag value={h.question_type} />
            <Text size="1" color="gray">{h.role_title}</Text>
          </Flex>
          <Text as="p">{h.question_text}</Text>
        </Card>
      ))}
    </>
  );
}
