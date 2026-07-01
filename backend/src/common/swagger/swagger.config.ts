const customSiteTitle = 'exames-lab API';

const swaggerOptions = {
  customSiteTitle,
  swaggerOptions: {
    persistAuthorization: true,
  },
};

const swaggerTitle = 'exames-lab API';

const swaggerDescription = `
  <p>REST API for the exames-lab blood-exam tracking app.</p>
  <p>Built with NestJS + Prisma + PostgreSQL. The API follows RESTful principles.</p>
`;

export { swaggerOptions, swaggerTitle, swaggerDescription };
