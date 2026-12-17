import { useLiveOrders } from "./hooks/use-live-orders"



export function Home() {
	const { data: orders = [], isLoading, isError } = useLiveOrders()

	if (isLoading) return <p>Loading...</p>
	if (isError) return <p>Failed to load orders</p>

	return (
		<main className="min-h-screen bg-slate-950 p-10">
			<div className="mx-auto w-6/12 text-slate-50 border border-slate-700 p-6 rounded-lg">
				<table className="w-full">
					<thead>
						<tr className=" border-b border-slate-700">
							<th className="py-2 px-4">Order</th>
							<th className="py-2 px-4">Description</th>
							<th className="py-2 px-4">Customer</th>
						</tr>
					</thead>
					<tbody>
						{orders.map((order) => (
							<tr className="p-4 border-b border-slate-800 last:border-none hover:bg-slate-800" key={order.id}>
								<td className="py-1.5 px-4 text-center">{order.title}</td>
								<td className="py-1.5 px-4 text-center">{order.description}</td>
								<td className="py-1.5 px-4 text-center">{order.customer}</td>
							</tr>
						))
						}
					</tbody>
				</table>
			</div>
		</main >

	)
}
