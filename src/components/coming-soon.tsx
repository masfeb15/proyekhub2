import { Hammer } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";

export function ComingSoon({ title, tonggak, description }: { title: string; tonggak: number; description: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <CardContent className="flex items-start gap-3">
          <Hammer className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
          <div>
            <p className="font-semibold">Halaman ini dikerjakan di Tonggak {tonggak}</p>
            <p className="mt-1 text-sm text-muted">{description}</p>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
