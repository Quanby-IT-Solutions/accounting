/** The application uses HTTP/WebSockets and PostgreSQL only. Do not install
 * unused optional GraphQL and non-Postgres database adapters (or their parsers).
 * Keep this hook in Docker/pruned build contexts so frozen installs agree.
 */
module.exports = {
	hooks: {
		readPackage(pkg) {
			const unused =
				pkg.name === "@thallesp/nestjs-better-auth"
					? ["@nestjs/graphql", "graphql"]
					: pkg.name === "drizzle-orm"
						? ["mssql", "@types/mssql", "gel"]
						: []
			for (const name of unused) {
				if (pkg.peerDependencies) delete pkg.peerDependencies[name]
				if (pkg.peerDependenciesMeta) delete pkg.peerDependenciesMeta[name]
			}
			return pkg
		},
	},
}
