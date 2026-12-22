import { queryClient } from "./App";
import { useLiveOrders } from "./hooks/use-live-orders"
import { fetchOrders, type Order } from "./http/fetch-orders"



export function Home() {
	const { data: orders = [], isLoading, isError } = useLiveOrders()

	async function verify() {
		const server = await fetchOrders();
		const local = queryClient.getQueryData<Order[]>(['orders']) ?? []

		const localById = new Map(local.map((o) => [o.id, o]))
		let missing = 0
		let stale = 0

		for (const order of server) {
			const mine = localById.get(order.id)
			if (!mine) missing++;
			else if (mine.version !== order.version) stale++;
		}

		console.log(`Missing in screen: ${missing} | outdated: ${stale}`);
	}

	if (isLoading) return <p>Loading...</p>
	if (isError) return <p>Failed to load orders</p>

	return (
		<main className="min-h-screen bg-slate-950 p-10">
			<div className="mx-auto w-6/12 text-slate-50 border border-slate-700 p-6 rounded-lg space-y-4">
				<button className="w-full p-2 bg-slate-500 text-slate-900 rounded-lg hover:cursor-pointer" onClick={verify}>Verify</button>

				<table className="w-full">
					<thead>
						<tr className=" border-b border-slate-700">
							<th className="py-2 px-4">Order</th>
							<th className="py-2 px-4">Description</th>
							<th className="py-2 px-4">Customer</th>
							<th className="py-2 px-4">Status</th>
						</tr>
					</thead>
					<tbody>
						{orders.map((order) => (
							<tr className="p-4 border-b border-slate-800 last:border-none hover:bg-slate-800" key={order.id}>
								<td className="py-1.5 px-4 text-center">{order.title}</td>
								<td className="py-1.5 px-4 text-center">{order.description}</td>
								<td className="py-1.5 px-4 text-center">{order.customer}</td>
								<td className="py-1.5 px-4 text-center">{order.status}</td>
							</tr>
						))
						}
					</tbody>
				</table>
			</div>
		</main >

	)
}
